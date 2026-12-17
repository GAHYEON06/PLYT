import psycopg
import asyncio
import logging
import uuid
from aiohttp import web
from redis.exceptions import RedisError
from store import Store

DEFAULT = str(uuid.UUID(int=0))


class Rooms:
    def __init__(self, root, factory):
        self.store = Store()
        self.factory = factory
        self.root = root
        self.active = {}
        self.lock = asyncio.Lock()

    def attach(self, rid, title):
        root = self.root if rid == DEFAULT else self.root / "rooms" / rid
        self.active[rid] = self.factory(root, rid, title, self.store)

    async def lifespan(self, app):
        rows = await self.store.start()
        # One gateway owns this development database. Release stale sessions on restart.
        self.owner = await psycopg.AsyncConnection.connect(self.store.dsn, autocommit=True)
        try:
            cur = await self.owner.execute("SELECT pg_try_advisory_lock(736482191)")
            if not (await cur.fetchone())[0]:
                raise RuntimeError("Media database already has a gateway")
            await self.store.sql("""UPDATE plyt_media.broadcasts SET ended_at=now(),state='failed'
                                    WHERE ended_at IS NULL""")
            for rid, title in rows:
                self.attach(rid, title)
            await self.refresh()
            task = asyncio.create_task(self.heartbeat())
            try:
                yield
            finally:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
                await asyncio.gather(*(g.shutdown(app) for g in self.active.values()))
        finally:
            await self.owner.close()
            await self.store.redis.aclose()

    async def refresh(self):
        for room in list(self.active.values()):
            await self.access.sweep(room)
            await room.sync()

    async def heartbeat(self):
        while True:
            await asyncio.sleep(5)
            try:
                await self.refresh()
            except RedisError:
                logging.exception("Viewer heartbeat failed")

    def get(self, req):
        room = self.active.get(req.match_info.get("room", DEFAULT))
        if not room or room.closed:
            raise web.HTTPNotFound()
        return room

    async def create(self, req):
        body = await req.json()
        if not isinstance(body, dict):
            raise web.HTTPBadRequest()
        rid = str(uuid.uuid4())
        title = body.get("title", "PLYT")
        try:
            if str(uuid.UUID(str(rid))) != rid or rid == DEFAULT:
                raise ValueError()
        except ValueError:
            raise web.HTTPBadRequest()
        if not isinstance(title, str) or not 1 <= len(title.strip()) <= 80:
            raise web.HTTPBadRequest()
        async with self.lock:
            if rid not in self.active:
                if not await self.store.open(rid, title, req["user"]):
                    raise web.HTTPConflict()
                self.attach(rid, title)
                await self.active[rid].sync()
        return web.json_response({"roomId": rid, "title": self.active[rid].title})

    async def listing(self, req):
        rows = await self.store.sql("""SELECT id::text FROM plyt_media.rooms r WHERE closed_at IS NULL
            AND (owner_id=%s OR EXISTS(SELECT 1 FROM plyt_media.members m WHERE m.room_id=r.id
            AND m.user_id=%s AND kicked_at IS NULL))""", (req["user"],req["user"]))
        return web.json_response([await self.active[i].info() for i, in rows if i in self.active])

    async def close(self, req):
        async with self.lock:
            g = self.get(req)
            if g.id == DEFAULT:
                raise web.HTTPForbidden()
            g.closed = True
            try:
                await g.shutdown(req.app)
                await self.store.sql("UPDATE plyt_media.rooms SET closed_at=now() WHERE id=%s", (g.id,))
                del self.active[g.id]
            except Exception:
                g.closed = False
                raise
        return web.json_response({"ok": True})

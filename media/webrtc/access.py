"""Access policy shared by signaling, HLS and clip routes."""
import asyncio
import hashlib
import os
import secrets
import uuid

import aiohttp
import psycopg
from aiohttp import web
from redis.exceptions import RedisError


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def identifier(value):
    try:
        if str(uuid.UUID(str(value))) == value:
            return value
    except ValueError:
        pass
    raise web.HTTPBadRequest()


class Access:
    def __init__(self, rooms, auth_url):
        self.rooms = rooms
        self.db = rooms.store
        self.origin = auth_url or os.getenv("PLYT_ACCOUNT_URL", "http://127.0.0.1:18082")
        self.ttl = int(os.getenv("PLYT_SESSION_TTL", "86400"))

    async def login(self, req):
        # The legacy service verifies passwords. Its temporary credential never goes to the client.
        data = await req.json()
        if not isinstance(data, dict):
            raise web.HTTPBadRequest()
        payload = {k: data.get(k) for k in ("email", "password", "name") if k in data}
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=10)) as http:
            async with http.post(self.origin + req.path, json=payload) as r:
                result = await r.json()
                if not r.ok:
                    return web.json_response(result, status=r.status)
                account = result["data"]
            headers = {"Authorization": "Bearer " + account["token"]}
            async with http.post(self.origin + "/api/auth/logout", json={}, headers=headers) as r:
                if not r.ok:
                    raise web.HTTPServiceUnavailable()
        u = account["user"]
        await self.db.sql("""INSERT INTO plyt_media.users(id,email,name) VALUES (%s,%s,%s)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name,email=excluded.email,last_login=now()""",
                          (u["id"], u["email"], u["name"]))
        token = secrets.token_urlsafe(32)
        await self.db.redis.set("plyt:session:" + digest(token), u["id"], ex=self.ttl)
        return web.json_response(dict(ok=True, data=dict(user=u, token=token, expiresIn=self.ttl)))

    async def me(self, req):
        rows = await self.db.sql("SELECT name,email FROM plyt_media.users WHERE id=%s", (req["user"],))
        if not rows:
            raise web.HTTPUnauthorized()
        name, email = rows[0]
        return web.json_response(dict(ok=True, data=dict(id=req["user"], name=name, email=email, role="member")))

    async def logout(self, req):
        await self.db.redis.delete(req["session"])
        for g in list(self.rooms.active.values()):
            await self.disconnect(g, lambda who: who[1] == req["session"])
        return web.json_response({"ok": True, "data": {}})

    async def role(self, room, user):
        rows = await self.db.sql("""SELECT r.owner_id=%s FROM plyt_media.rooms r
            LEFT JOIN plyt_media.members m ON m.room_id=r.id AND m.user_id=%s
            WHERE r.id=%s AND r.closed_at IS NULL AND
            (r.owner_id=%s OR (m.user_id IS NOT NULL AND m.kicked_at IS NULL))""",
            (user, user, room, user))
        if not rows:
            raise web.HTTPForbidden()
        return "owner" if rows[0][0] else "viewer"

    async def check(self, req):
        token = req.headers.get("Authorization", "")
        if not token.startswith("Bearer ") or len(token) > 256:
            raise web.HTTPUnauthorized()
        req["session"] = "plyt:session:" + digest(token[7:])
        user = await self.db.redis.get(req["session"])
        if not user:
            raise web.HTTPUnauthorized()
        req["user"] = user.decode()
        if "room" in req.match_info:
            g = self.rooms.get(req)
            req["role"] = await self.role(g.id, req["user"])
            if (req.match_info.get("role") == "publish" or req.path.endswith(("/close","/kick","/invites"))) and req["role"] != "owner":
                raise web.HTTPForbidden()

    @web.middleware
    async def guard(self, req, handler):
        try:
            if req.path not in ("/", "/status", "/api/auth/register", "/api/auth/login"):
                await self.check(req)
            req["access"] = self
            return await handler(req)
        except (psycopg.Error, RedisError, aiohttp.ClientError, asyncio.TimeoutError):
            raise web.HTTPServiceUnavailable(text="AUTH_OR_STORAGE_UNAVAILABLE")
        except (ValueError, KeyError, TypeError):
            raise web.HTTPBadRequest()

    async def invite(self, req):
        token = secrets.token_urlsafe(32)
        await self.db.sql("""INSERT INTO plyt_media.invites VALUES (%s,%s,now()+interval '10 minutes',NULL)""",
                          (digest(token), req.match_info["room"]))
        return web.json_response({"token":token,"expiresIn":600})

    async def accept(self, req):
        token = (await req.json())["token"]
        if not isinstance(token,str) or len(token) != 43:
            raise web.HTTPBadRequest()
        user = req["user"]
        rows = await self.db.sql("""WITH redeemed AS (
            UPDATE plyt_media.invites i SET used_by=%s FROM plyt_media.rooms r
            WHERE i.digest=%s AND i.used_by IS NULL AND i.expires_at>now()
              AND i.room_id=r.id AND r.closed_at IS NULL AND r.owner_id<>%s
              AND NOT EXISTS(SELECT 1 FROM plyt_media.members WHERE room_id=r.id AND user_id=%s)
            RETURNING i.room_id)
            INSERT INTO plyt_media.members(room_id,user_id) SELECT room_id,%s FROM redeemed
            ON CONFLICT DO NOTHING RETURNING room_id::text""", (user,digest(token),user,user,user))
        if not rows:
            raise web.HTTPForbidden()
        return web.json_response({"roomId":rows[0][0],"role":"viewer"})

    async def disconnect(self, g, matches):
        async with g.negotiating:
            for key, who in list(g.identities.items()):
                if matches(who):
                    await g.close(key)

    async def kick(self, req):
        g = self.rooms.get(req)
        target = (await req.json())["userId"]
        if not isinstance(target, str) or target == req["user"]:
            raise web.HTTPBadRequest()
        rows = await self.db.sql("""UPDATE plyt_media.members SET kicked_at=now()
              WHERE room_id=%s AND user_id=%s AND kicked_at IS NULL RETURNING user_id""", (g.id,target))
        if not rows:
            raise web.HTTPNotFound()
        await self.disconnect(g, lambda who: who[0] == target)
        return web.json_response({"ok":True})

    async def sweep(self, g):
        for user, session in set(g.identities.values()):
            try:
                valid = await self.db.redis.exists(session)
            except RedisError:
                valid = False
            if not valid:
                await self.disconnect(g, lambda who: who[1] == session)

    def routes(self, app):
        app.router.add_post("/api/auth/{op:register|login}", self.login)
        app.router.add_post("/api/auth/logout", self.logout)
        app.router.add_get("/api/me", self.me)
        app.router.add_post("/rooms/{room}/invites", self.invite)
        app.router.add_post("/invites/accept", self.accept)
        app.router.add_post("/rooms/{room}/kick", self.kick)

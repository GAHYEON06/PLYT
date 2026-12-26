"""Loopback-only, multi-room WebRTC development gateway."""
import asyncio
import logging
import os
import secrets
import uuid
from pathlib import Path

from aiohttp import web
from aiortc import RTCPeerConnection, RTCConfiguration, RTCSessionDescription
from aiortc.contrib.media import MediaRelay
from recorder import Recorder
from replay import install, p
from rooms import Rooms
from access import Access
from redis.exceptions import RedisError

HERE = Path(__file__).resolve().parent


class Gateway:
    def __init__(self, root, rid, title, store):
        self.id, self.title, self.store = rid, title, store
        self.closed = False
        self.exporting = asyncio.Lock()
        self.negotiating = asyncio.Lock()
        self.counter = "plyt:media:room:" + rid + ":viewers"
        self.root = root
        self.peers = {}
        self.identities = {}
        self.publisher = None
        self.recorder = None
        self.closing = False
        self.sources = {}

    def count(self):
        return sum(k != self.publisher and v.connectionState == "connected"
                   for k, v in self.peers.items())

    async def sync(self):
        try:
            await self.store.redis.set(self.counter, self.count(), ex=15)
        except RedisError:
            return False
        return True

    async def close(self, key):
        self.identities.pop(key, None)
        pc = self.peers.pop(key, None)
        if pc is None:
            return
        publishing = key == self.publisher
        try:
            if publishing:
                self.closing = True
                self.publisher = None
                self.sources.clear()
                await asyncio.gather(*(self.close(k) for k in list(self.peers)))
                if self.recorder:
                    try:
                        await self.recorder.stop()
                    finally:
                        state = "finished" if self.recorder.state == "finished" else "failed"
                        await self.store.finish(self.recorder.root.name, state)
        finally:
            await pc.close()
            await self.sync()
            if publishing:
                self.closing = False

    async def offer(self, req):
        async with self.negotiating:
            if self.closed:
                raise web.HTTPGone()
            await req["access"].check(req)
            return await self.negotiate(req)

    async def negotiate(self, req):
        role = req.match_info["role"]
        body = await req.json()
        if not isinstance(body, dict) or not isinstance(body.get("sdp"), str):
            raise web.HTTPBadRequest()
        if self.closing or (role == "publish" and self.publisher):
            raise web.HTTPConflict(text="방송 중이거나 녹화를 마무리하고 있어요.")
        if role == "view" and (not self.publisher or not self.sources):
            raise web.HTTPConflict(text="송출을 먼저 시작해 주세요.")
        if len(self.peers) >= 5:
            raise web.HTTPTooManyRequests()
        key = secrets.token_hex(24)
        pc = RTCPeerConnection(RTCConfiguration(iceServers=[]))
        self.peers[key] = pc
        self.identities[key] = (req["user"],req["session"])
        if role == "publish":
            self.publisher = key
            self.recorder = None
            self.relay = MediaRelay()

        @pc.on("connectionstatechange")
        async def state():
            if pc.connectionState == "failed":
                logging.warning("WebRTC %s failed in room %s (ICE %s)", role, self.id, pc.iceConnectionState)
            if pc.connectionState == "connected":
                await self.sync()
                if key == self.publisher and self.recorder:
                    await self.store.sql("""UPDATE plyt_media.broadcasts SET state='live'
                        WHERE id=%s AND ended_at IS NULL""", (self.recorder.root.name,))
            if pc.connectionState in ("failed", "closed"):
                await self.close(key)

        async def deadline():
            await asyncio.sleep(15)
            if pc.connectionState != "connected":
                await self.close(key)

        try:
            await pc.setRemoteDescription(RTCSessionDescription(sdp=body["sdp"], type="offer"))
            if role == "publish":
                tracks = [r.track for r in pc.getReceivers() if r.track is not None]
                sources = {t.kind: t for t in tracks}
                if "video" not in sources or len(tracks) != len(sources):
                    raise web.HTTPBadRequest(text="영상 1개와 선택적 오디오 1개가 필요합니다.")
                for tr in pc.getTransceivers():
                    tr.direction = "recvonly"
                self.sources = sources
                stream = str(uuid.uuid4())
                await self.store.publish(self.id, stream)
                self.recorder = Recorder(self.root / stream,
                                         [self.relay.subscribe(t, buffered=False) for t in tracks])

                @sources["video"].on("ended")
                async def ended():
                    await self.close(key)
            else:
                if "video" not in self.sources:
                    raise web.HTTPConflict()
                for t in self.sources.values():
                    pc.addTrack(self.relay.subscribe(t, buffered=False))
            await pc.setLocalDescription(await pc.createAnswer())
            asyncio.create_task(deadline())
            return web.json_response({"type": "answer", "sdp": pc.localDescription.sdp, "key": key})
        except Exception:
            await self.close(key)
            raise

    async def status(self, req):
        return web.json_response(dict(await self.info(),role=req["role"]))

    async def info(self):
        try:
            count = await self.store.redis.get(self.counter)
        except RedisError:
            count = None
        r = self.recorder
        pc = self.peers.get(self.publisher)
        segments = await asyncio.to_thread(self.segment_count, r.root) if r else 0
        return dict(roomId=self.id, title=self.title, live=bool(pc and pc.connectionState == "connected"),
            viewers=int(count) if count else self.count(),
            recording=r.state if r else "idle", streamId=r.root.name if r else None,
            audio="audio" in self.sources,
            segments=segments)

    @staticmethod
    def segment_count(root):
        # Count published segments only, without scanning files on the WebRTC loop.
        try:
            return len(p.read(root / "live/segments.json"))
        except FileNotFoundError:
            return 0

    async def leave(self, req):
        body = await req.json()
        if self.identities.get(body["key"]) != (req["user"],req["session"]):
            raise web.HTTPForbidden()
        await self.close(body["key"])
        return web.json_response({"ok": True})

    async def shutdown(self, app):
        async with self.negotiating:
            for key in list(self.peers):
                await self.close(key)
            await self.sync()


@web.middleware
async def local(req, handler):
    if req.host.split(":")[0] not in ("127.0.0.1", "localhost"):
        raise web.HTTPForbidden()
    if req.headers.get("Origin", f"http://{req.host}") != f"http://{req.host}":
        raise web.HTTPForbidden()
    if req.method == "POST" and req.content_type != "application/json":
        raise web.HTTPUnsupportedMediaType()
    response = await handler(req)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    return response


def create_app(root, auth_url=None, *, store=None, access=Access):
    rooms = Rooms(root, Gateway, store)
    rooms.access = access(rooms, auth_url)
    app = web.Application(middlewares=[local, rooms.access.guard], client_max_size=65536)
    rooms.access.routes(app)
    app.cleanup_ctx.append(rooms.lifespan)
    app.router.add_post("/rooms", rooms.create)
    app.router.add_get("/rooms", rooms.listing)
    app.router.add_post("/rooms/{room}/close", rooms.close)

    async def index(req):
        return web.Response(text="PLYT · 로그인 후 React 방송실에서 이용하세요.")

    async def offer(req):
        return await rooms.get(req).offer(req)

    async def leave(req):
        return await rooms.get(req).leave(req)

    async def status(req):
        return await rooms.get(req).status(req)

    app.router.add_get("/", index)
    async def ready(req):
        return web.json_response({"ok": True})

    app.router.add_get("/status", ready)
    for prefix in ("/rooms/{room}",):
        app.router.add_post(prefix + "/offer/{role:publish|view}", offer)
        app.router.add_post(prefix + "/leave", leave)
        app.router.add_get(prefix + "/status", status)
        install(app, rooms, prefix)
    return app


if __name__ == "__main__":
    web.run_app(create_app(Path("data/media").resolve()), host="127.0.0.1",
                port=int(os.getenv("PLYT_RTC_PORT", "18085")), access_log=None)

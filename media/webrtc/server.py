"""Loopback-only, single broadcast WebRTC development gateway."""
import asyncio
import os
import secrets
import uuid
from pathlib import Path

from aiohttp import web
from aiortc import RTCPeerConnection, RTCConfiguration, RTCSessionDescription
from aiortc.contrib.media import MediaRelay
from recorder import Recorder
from replay import install

HERE = Path(__file__).resolve().parent


class Gateway:
    def __init__(self, root):
        self.root = root
        self.peers = {}
        self.publisher = None
        self.recorder = None
        self.closing = False
        self.sources = {}

    async def close(self, key):
        pc = self.peers.pop(key, None)
        if pc is None:
            return
        if key == self.publisher:
            self.closing = True
            self.publisher = None
            self.sources.clear()
            await asyncio.gather(*(self.close(k) for k in list(self.peers)))
            if self.recorder:
                await self.recorder.stop()
            self.closing = False
        await pc.close()

    async def offer(self, req):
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
        if role == "publish":
            self.publisher = key
            self.recorder = None
            self.relay = MediaRelay()

        @pc.on("connectionstatechange")
        async def state():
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
                self.recorder = Recorder(self.root / str(uuid.uuid4()),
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
        r = self.recorder
        pc = self.peers.get(self.publisher)
        return web.json_response(dict(live=bool(pc and pc.connectionState == "connected"),
            viewers=sum(k != self.publisher and v.connectionState == "connected" for k,v in self.peers.items()),
            recording=r.state if r else "idle", streamId=r.root.name if r else None,
            audio="audio" in self.sources,
            segments=len(list((r.root/"live").glob("*.ts"))) if r and (r.root/"live/segments.json").is_file() else 0))

    async def leave(self, req):
        body = await req.json()
        await self.close(body["key"])
        return web.json_response({"ok": True})

    async def shutdown(self, app):
        for key in list(self.peers):
            await self.close(key)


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


def create_app(root):
    gateway = Gateway(root)
    app = web.Application(middlewares=[local], client_max_size=65536)
    app.router.add_post("/offer/{role:publish|view}", gateway.offer)
    app.router.add_post("/leave", gateway.leave)
    app.router.add_get("/status", gateway.status)
    async def index(req):
        return web.FileResponse(HERE/"index.html")
    app.router.add_get("/", index)
    install(app, gateway)
    app.on_shutdown.append(gateway.shutdown)
    return app


if __name__ == "__main__":
    web.run_app(create_app(Path("data/media").resolve()), host="127.0.0.1",
                port=int(os.getenv("PLYT_RTC_PORT", "18085")), access_log=None)

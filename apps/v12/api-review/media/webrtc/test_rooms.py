from test_accounts import accounts, register, Scoped
"""Exercise two independent WebRTC sessions on a disposable media database."""
import asyncio
import os
import subprocess
import tempfile
import uuid
from pathlib import Path

from aiohttp import ClientSession, web
from aiortc import RTCPeerConnection, RTCConfiguration
from server import create_app
from store import Store
from test_e2e import Video, exchange


class Solid(Video):
    def __init__(self, y):
        super().__init__()
        self.y = y

    async def recv(self):
        frame = await super().recv()
        for plane, value in zip(frame.planes, (self.y, 128, 128)):
            plane.update(bytes([value]) * plane.buffer_size)
        return frame


async def run(root):
    async with accounts() as origin:
        await exercise(root, origin)


async def exercise(root, origin):
    db = Store()
    runner = web.AppRunner(create_app(root,origin))
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 0).start()
    base = f"http://127.0.0.1:{runner.addresses[0][1]}"
    peers = []

    async def connect(room, level=None):
        pc = RTCPeerConnection(RTCConfiguration(iceServers=[]))
        peers.append(pc)
        if level:
            pc.addTrack(Solid(level))
        else:
            pc.addTransceiver("video", direction="recvonly")
        async with ClientSession(base,headers=http.headers) as client:
            class Scoped:
                def post(self, path, **kw):
                    return client.post("/rooms/" + room + path, **kw)
            key = await exchange(Scoped(), pc, "publish" if level else "view")
        if not level:
            frame = await pc.getReceivers()[0].track.recv()
            return key, bytes(frame.planes[0])[0]
        return key

    async with ClientSession(base) as http:
        async def call(path, data=None, code=200):
            async with http.request("GET" if data is None else "POST", path, json=data) as r:
                assert r.status == code, (path, r.status, await r.text())
                if code == 200:
                    return await r.json()
        try:
            await register(http)
            ids = [(await call("/rooms", {"title": n}))["roomId"] for n in ("dark", "bright")]
            a, b = ["/rooms/" + i for i in ids]
            assert set(ids) <= {r["roomId"] for r in await call("/rooms")}
            await asyncio.gather(connect(ids[0], 45), connect(ids[1], 205))
            va, vb = await asyncio.gather(*(connect(i) for i in ids))
            assert va[1] < 80 and vb[1] > 170, (va, vb)
            second = await connect(ids[0])
            keys = ["plyt:media:room:" + i + ":viewers" for i in ids]
            assert await db.redis.mget(keys) == [b"2", b"1"]
            assert 0 < await db.redis.ttl(keys[0]) <= 15
            await call(b + "/leave", {"key": second[0]}, code=403)
            assert (await call(a + "/status"))["viewers"] == 2
            await call(a + "/leave", {"key": second[0]})
            assert await db.redis.mget(keys) == [b"1", b"1"]
            print("PASS separate WebRTC frames and Redis 2/1 -> 1/1")
            target = 124000 if os.getenv("LONG_REPLAY") else 6000

            async def record(path):
                sid = (await call(path + "/status"))["streamId"]
                route = path + "/replay/" + sid
                while True:
                    async with http.get(route + "/window") as r:
                        if r.ok and (await r.json())["latestMs"] >= target:
                            break
                    await asyncio.sleep(.5)
                edit = await call(route + "/begin", {})
                start = edit["earliestMs"]
                if target > 120000:
                    assert start > 0 and edit["anchorMs"] - start == 120000
                clip = await call(route + "/save", dict(editId=edit["editId"], startMs=start,
                                  endMs=start+2000, requestId=str(uuid.uuid4())))
                return sid, clip["clipId"]

            streams = await asyncio.gather(record(a), record(b))
            for idx, path in enumerate((a, b)):
                sid, cid = streams[idx]
                assert [c["clipId"] for c in await call(path + "/replay/clips")] == [cid]
                other = (b, a)[idx] + "/replay/" + sid
                await call(other + "/live/index.m3u8", code=404)
                await call(other + "/clips/" + cid + "/clip.mp4", code=404)
                file = root / "rooms" / ids[idx] / sid / "clips" / cid / "clip.mp4"
                grey = await asyncio.to_thread(subprocess.check_output, ["ffmpeg", "-v", "error",
                    "-i", str(file), "-frames:v", "1", "-vf", "scale=1:1", "-pix_fmt", "gray", "-f", "rawvideo", "-"])
                assert grey[0] < 80 if idx == 0 else grey[0] > 170
                assert await db.sql("SELECT id FROM plyt_media.clips WHERE id=%s AND broadcast_id=%s", (cid,sid))
            print("PASS isolated buffers, clips and DB", target)
            await call(a + "/close", {})
            await call(a + "/status", code=404)
            assert (await call(b + "/status"))["live"]
            assert await db.redis.mget(keys) == [b"0", b"1"]
            await call(b + "/close", {})
            assert await db.redis.get(keys[1]) == b"0"
            for sid, _ in streams:
                assert await db.sql("SELECT id FROM plyt_media.broadcasts WHERE id=%s AND state='finished' AND ended_at IS NOT NULL", (sid,))
            print("PASS independent shutdown")
        finally:
            await asyncio.gather(*(pc.close() for pc in peers))
            await runner.cleanup()
            await db.redis.aclose()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        asyncio.run(asyncio.wait_for(run(Path(tmp)), 190 if os.getenv("LONG_REPLAY") else 35))

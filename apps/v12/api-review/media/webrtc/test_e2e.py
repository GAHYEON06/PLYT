from test_accounts import accounts, register, Scoped
import asyncio
import json
import math
from array import array
from fractions import Fraction
from pathlib import Path
import sys
import tempfile
import uuid

import av
from aiohttp import ClientSession, web
from aiortc import (AudioStreamTrack, VideoStreamTrack, RTCPeerConnection,
                    RTCConfiguration, RTCSessionDescription)
from server import create_app
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pipeline


class Video(VideoStreamTrack):
    async def recv(self):
        pts, base = await self.next_timestamp()
        f = av.VideoFrame(320,180,"yuv420p")
        for plane, value in zip(f.planes, (170 if pts//90000 % 2 else 60, 90, 180)):
            plane.update(bytes([value])*plane.buffer_size)
        f.pts, f.time_base = pts, base
        return f


class Audio(AudioStreamTrack):
    async def recv(self):
        t = await super().recv()
        f = av.AudioFrame(format="s16", layout="mono", samples=t.samples)
        f.planes[0].update(array("h", [int(5000*math.sin(i*math.pi/10)) for i in range(t.samples)]))
        f.pts, f.sample_rate, f.time_base = t.pts, t.sample_rate, Fraction(1,t.sample_rate)
        return f


async def exchange(http, pc, role):
    await pc.setLocalDescription(await pc.createOffer())
    async with http.post("/offer/"+role,json={"sdp":pc.localDescription.sdp}) as res:
        assert res.status==200,await res.text()
        body=await res.json()
    await pc.setRemoteDescription(RTCSessionDescription(sdp=body["sdp"],type="answer"))
    return body["key"]


async def run(root):
    async with accounts() as origin:
        await exercise(root, origin)


async def exercise(root, origin):
    runner=web.AppRunner(create_app(root,origin))
    await runner.setup()
    site=web.TCPSite(runner,"127.0.0.1",0)
    await site.start()
    port=runner.addresses[0][1]
    pub, viewer = [RTCPeerConnection(RTCConfiguration(iceServers=[])) for _ in range(2)]
    try:
        async with ClientSession(f"http://127.0.0.1:{port}") as client:
            await register(client)
            async with client.post("/rooms",json={}) as r:
                rid=(await r.json())["roomId"]
            http=Scoped(client,"/rooms/"+rid)
            root=root/"rooms"/rid
            async def status():
                async with http.get("/status") as r:
                    return await r.json()
            async with http.post("/offer/view",json={"sdp":""}) as r:
                assert r.status==409
            pub.addTrack(Video())
            pub.addTrack(Audio())
            key=await exchange(http,pub,"publish")
            async with http.post("/offer/publish",json={"sdp":""}) as r:
                assert r.status==409
            for kind in ("video","audio"):
                viewer.addTransceiver(kind,direction="recvonly")
            vk=await exchange(http,viewer,"view")
            tracks={r.track.kind:r.track for r in viewer.getReceivers()}
            levels=[]
            for _ in range(55):
                frame=await tracks["video"].recv()
                assert (frame.width,frame.height)==(320,180)
                levels.append(bytes(frame.planes[0])[0])
            assert max(levels)-min(levels)>70
            peaks=[]
            for _ in range(20):
                frame=await tracks["audio"].recv()
                peaks.append(max(array("h",bytes(frame.planes[0]))))
            assert max(peaks)>500
            for _ in range(100):
                current=await status()
                assert current["recording"] != "failed", current
                folder=root/current["streamId"]
                if (folder/"live/segments.json").exists() and pipeline.status(folder)["latestMs"]>=4000:
                    break
                await asyncio.sleep(.1)
            else:
                raise AssertionError("no live HLS")
            assert current["live"] and current["viewers"]==1
            base = "/replay/" + folder.name + "/"
            async with http.get(base + "window") as r:
                assert (await r.json())["latestMs"] >= 4000
            async with http.get(base + "live/index.m3u8") as r:
                assert r.content_type == "application/vnd.apple.mpegurl"
                assert "#EXT-X-ENDLIST" not in await r.text()
            async with http.post(base + "begin", json={}) as r:
                edit = await r.json()
            async with http.get(base + edit["editId"] + "/index.m3u8") as r:
                assert "#EXT-X-ENDLIST" in await r.text()
            async with http.get(base + "live/99999999.ts") as r:
                assert r.status == 404
            async with http.post(base + "save", json=dict(editId=edit["editId"],
                    startMs=0, endMs=120001, requestId=str(uuid.uuid4()))) as r:
                assert r.status == 400
            async with http.post(base + "begin", json={}, headers={"Origin": "https://example.org"}) as r:
                assert r.status == 403
            print("PASS: publisher -> WebRTC relay -> viewer, video/audio and live HLS",current)
            async with http.post("/leave",json={"key":vk}) as r:
                assert r.status==200
            assert (await status())["live"]
            async with http.post("/leave",json={"key":key}) as r:
                assert r.status==200
            current=await status()
            assert not current["live"] and current["recording"]=="finished",current
            assert "#EXT-X-ENDLIST" in (folder/"live/index.m3u8").read_text()
            payload = dict(editId=edit["editId"], requestId=str(uuid.uuid4()), startMs=500, endMs=3500)
            async with http.post(base + "save", json=payload) as r:
                clip = await r.json()
            async with http.post(base + "save", json=payload) as r:
                assert await r.json() == clip
            async with http.post(base + "cancel", json={"editId": edit["editId"]}) as r:
                assert r.status == 200
            async with http.get(base + edit["editId"] + "/index.m3u8") as r:
                assert r.status == 404
            async with http.get("/replay/clips") as r:
                assert [item["clipId"] for item in await r.json()] == [clip["clipId"]]
            out=folder/"clips"/clip["clipId"]
            v,a=pipeline.probe(out/"clip.mp4")
            assert (v["codec_name"],a["codec_name"])==("h264","aac")
            assert abs(float(v["duration"])-3)<.08 and abs(float(a["duration"])-3)<.15
            assert pipeline.probe(out/"thumbnail.jpg")[0]["codec_name"]=="mjpeg"
            print("PASS: stopped broadcast -> protected 3s clip and JPEG")
    finally:
        await pub.close()
        await viewer.close()
        await runner.cleanup()


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp:
        asyncio.run(asyncio.wait_for(run(Path(tmp)),40))

"""Verify distinct decoded HLS and MP4 signals for two concurrent publishers."""

import asyncio
import io
import math
from array import array
from urllib.parse import urljoin

import av
from aiortc import (
    AudioStreamTrack,
    VideoStreamTrack,
    RTCConfiguration,
    RTCPeerConnection,
    RTCSessionDescription,
)


class Shade(VideoStreamTrack):
    def __init__(self, level):
        super().__init__()
        self.level = level

    async def recv(self):
        frame = await super().recv()
        y = frame.planes[0]
        y.update(bytes([self.level]) * y.buffer_size)
        return frame


class Tone(AudioStreamTrack):
    def __init__(self, hz):
        super().__init__()
        self.hz = hz

    async def recv(self):
        f = await super().recv()
        step = 2 * math.pi * self.hz / f.sample_rate
        f.planes[0].update(
            array(
                "h",
                (int(9000 * math.sin(step * (f.pts + i))) for i in range(f.samples)),
            ).tobytes()
        )
        return f


def verify(payload, level, hz):
    samples = array("h")
    levels = []
    resample = av.AudioResampler(format="s16", layout="mono", rate=8000)
    with av.open(io.BytesIO(payload)) as media:
        for f in media.decode():
            if isinstance(f, av.VideoFrame):
                levels.append(bytes(f.planes[0])[100])
            elif isinstance(f, av.AudioFrame):
                for a in resample.resample(f):
                    samples.frombytes(bytes(a.planes[0])[: 2 * a.samples])
    assert len(levels) >= 10 and max(abs(v - level) for v in levels) < 15, levels
    assert len(samples) > 8000, len(samples)

    def amplitude(freq):
        coeff = 2 * math.cos(math.tau * freq / 8000)
        a = b = 0
        for x in samples:
            a, b = x + coeff * a - b, a
        return math.sqrt(a * a + b * b - coeff * a * b) / len(samples)

    own, other = amplitude(hz), amplitude(1320 - hz)
    print(
        "Decoded",
        len(levels),
        "frames, Y",
        levels[0],
        "Hz",
        hz,
        "signal",
        round(own),
        "other",
        round(other),
        flush=True,
    )
    assert own > 100 and own > other * 10, (own, other)


async def run_pair(host, second, viewer, live, read, seconds):
    peers = []

    async def publish(client, sid, level, hz):
        pc = RTCPeerConnection(RTCConfiguration(iceServers=[]))
        peers.append(pc)
        client.fps = 30
        pc.addTrack(Shade(level))
        pc.addTrack(Tone(hz))
        await pc.setLocalDescription(await pc.createOffer())
        result = await client.call(
            37, dict(streamId=sid, sdp=pc.localDescription.sdp), liveId=live
        )
        await pc.setRemoteDescription(
            RTCSessionDescription(type="answer", sdp=result["sdp"])
        )
        for _ in range(80):
            if pc.connectionState == "connected":
                return
            await asyncio.sleep(0.1)
        raise TimeoutError("publisher")

    async def reject(code, **query):
        try:
            await viewer.call(52, liveId=live, query=query)
        except RuntimeError as e:
            assert str(e) == code, e
        else:
            raise AssertionError(query)

    async def check(sid, level, hz, save=True):
        w = await viewer.call(52, liveId=live, query=dict(streamId=sid, offsetMs=2000))
        span = w["latestMs"] - w["earliestMs"]
        assert (
            w["streamId"] == sid
            and span == min(w["latestMs"], 120000)
            and not w["gaps"]
        ), w.keys()
        if seconds >= 130 and save:
            assert span == 120000, span
        await reject("OUT_OF_WINDOW", streamId=sid, offsetMs=120001)

        async def segment(data, index):
            url = data["playlistUrl"]
            names = [
                n
                for n in (await read(viewer, url)).decode().splitlines()
                if n.endswith(".ts")
            ]
            await asyncio.to_thread(
                verify, await read(viewer, urljoin(url, names[index])), level, hz
            )

        await segment(w, -1)
        if not save:
            return w["latestMs"]
        edit = await viewer.call(53, liveId=live, query=dict(streamId=sid))
        assert edit["streamId"] == sid and edit["liveId"] == live
        assert edit["windowMs"] == w["windowMs"] == 120000
        assert edit["anchorMs"] - edit["earliestMs"] == min(120000, edit["anchorMs"])
        await segment(edit, 0)
        end = edit["anchorMs"]
        body = dict(title="Same title", startMs=end - 2000, endMs=end)
        job = await viewer.call(55, body, editId=edit["editId"])
        duplicate = await viewer.call(55, body, editId=edit["editId"])
        assert job["jobId"] == duplicate["jobId"]
        for _ in range(120):
            state = await viewer.call(56, jobId=job["jobId"])
            assert state["status"] != "failed", state
            if state["status"] == "ready":
                media = await viewer.call(67, clipId=state["clipId"])
                await asyncio.to_thread(
                    verify, await read(viewer, media["playbackUrl"]), level, hz
                )
                return state["clipId"], w["latestMs"]
            await asyncio.sleep(0.25)
        raise TimeoutError("encoding")

    try:
        await publish(host, live, 48, 440)
        sid = (await second.call(86, {}, liveId=live))["streamId"]
        await publish(second, sid, 192, 880)
        await asyncio.sleep(seconds)
        await reject("STREAM_REQUIRED")
        a, b = await asyncio.gather(check(live, 48, 440), check(sid, 192, 880))
        assert a[0] != b[0]
        await host.call(87, liveId=live, streamId=live)
        await reject("STREAM_NOT_FOUND", streamId=live)
        await asyncio.sleep(3)
        assert await check(sid, 192, 880, False) > b[1]
        print("PASS dual HLS, snapshots, MP4, stream isolation and continuity")
    finally:
        await asyncio.gather(*(pc.close() for pc in peers))

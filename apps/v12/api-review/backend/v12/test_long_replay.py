"""Real-time WebRTC soak. Only synthetic media, localhost and an isolated database."""

import asyncio, os, sys, time, json, tempfile, subprocess, socket
from pathlib import Path
from urllib.parse import urljoin
import psutil
from aiortc import (
    RTCPeerConnection,
    RTCConfiguration,
    RTCSessionDescription,
    VideoStreamTrack,
    AudioStreamTrack,
)

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "native"))
from publish import Client


class Pattern(VideoStreamTrack):
    async def recv(self):
        frame = await super().recv()
        y = frame.planes[0]
        y.update(bytes([30 + (frame.pts // 3000) % 180]) * y.buffer_size)
        return frame


async def run(folder, port, seconds, output, worker):
    host, b, c = [Client(port) for _ in range(3)]
    host.fps = 30
    pc = RTCPeerConnection(RTCConfiguration(iceServers=[]))
    samples = []
    saved = set()

    async def clip(client):
        edit = await client.call(53, liveId=live)
        end = edit["anchorMs"]
        body = dict(title=f"Test {len(samples)}", startMs=end - 2000, endMs=end)
        item = await client.call(55, body, editId=edit["editId"])
        duplicate = await client.call(55, body, editId=edit["editId"])
        assert duplicate["jobId"] == item["jobId"]
        for _ in range(150):
            state = await client.call(56, jobId=item["jobId"])
            assert state["status"] != "failed", state
            if state["status"] == "ready":
                cid = state["clipId"]
                assert cid not in saved
                saved.add(cid)
                out = folder / live / "clips" / cid
                assert (out / "thumbnail.jpg").stat().st_size > 0
                assert (
                    abs(
                        json.loads((out / "clip.json").read_text())["durationMs"] - 2000
                    )
                    < 80
                )
                media = await client.call(67, clipId=cid)
                assert b"ftyp" in (await read(client, media["playbackUrl"]))[:32]
                return
            await asyncio.sleep(0.2)
        raise TimeoutError("clip encoding")

    async def read(client, url, status=200):
        path = url.split("/api/v1/")[1]
        async with client.http.get(client.base + "/" + path) as response:
            assert response.status == status, (response.status, status)
            return await response.read()

    try:
        for i, client in enumerate([host, b, c]):
            for _ in range(100):
                try:
                    user = await client.call(
                        1,
                        dict(
                            name="replay" + str(i),
                            email=f"lab{i}@example.org",
                            password="temp-session-123",
                        ),
                    )
                    break
                except OSError:
                    await asyncio.sleep(0.25)
            else:
                raise RuntimeError("worker startup failed")
            if not i:
                room = (await host.call(14, dict(title="Replay lab")))["room"]["roomId"]
            else:
                inv = await host.call(
                    24, dict(recipientId=user["me"]["user"]["userId"]), roomId=room
                )
                await client.call(
                    26, dict(decision="accept"), invitationId=inv["invitationId"]
                )
        live = (await host.call(34, roomId=room))["liveId"]
        if output is None:
            from test_multi_recording import run_pair
            return await run_pair(host, b, c, live, read, seconds)
        root = folder / live / "live"
        pc.addTrack(Pattern())
        pc.addTrack(AudioStreamTrack())
        await pc.setLocalDescription(await pc.createOffer())
        offer = await host.call(37, dict(sdp=pc.localDescription.sdp), liveId=live)
        await pc.setRemoteDescription(
            RTCSessionDescription(type="answer", sdp=offer["sdp"])
        )
        start = time.monotonic()
        print("Started", time.strftime("%H:%M:%S"), "target", seconds, flush=True)
        old = None
        while True:
            await asyncio.sleep(5 if not samples else 15)
            elapsed = time.monotonic() - start
            assert pc.connectionState == "connected", pc.connectionState
            try:
                window = await b.call(52, liveId=live)
            except RuntimeError as e:
                if str(e) == "REPLAY_NOT_READY" and elapsed < 60:
                    continue
                raise
            end = window["latestMs"]
            span = end - window["earliestMs"]
            assert span == min(120000, end) and not window["gaps"]
            assert not samples or end > samples[-1]["endMs"]
            for client, offset in [(b, min(10000, span)), (c, span)]:
                data = await client.call(52, liveId=live, query={"offsetMs": offset})
                url = data["playlistUrl"]
                manifest = (await read(client, url)).decode()
                names = [n for n in manifest.splitlines() if n.endswith(".ts")]
                assert 1 <= len(names) <= 60
                part = urljoin(
                    url, names[-min(len(names), max(1, (offset + 1999) // 2000))]
                )
                try:
                    payload = await read(client, part)
                except AssertionError:
                    if offset != 120000:
                        raise
                    payload = await read(client, urljoin(url, names[1]))
                assert payload[0] == 71 and len(payload) % 188 == 0
                if old is None:
                    old = (part, time.monotonic())
            if old and 135 < elapsed < 270:
                await read(b, old[0], 410)
            try:
                await c.call(52, liveId=live, query={"offsetMs": 120001})
            except RuntimeError as e:
                assert str(e) == "OUT_OF_WINDOW", e
            else:
                raise AssertionError("limit bypass")
            if os.getenv("PLYT_CLIP_SOAK"):
                await asyncio.gather(clip(b), clip(c))
            processes = [worker, *worker.children(recursive=True)]
            rss = sum(p.memory_info().rss for p in processes if p.is_running())
            files = list(root.glob("*.ts"))
            disk = 0
            for file in files:
                try:
                    disk += file.stat().st_size
                except FileNotFoundError:
                    continue
            samples.append(
                dict(
                    **({"savedClips": len(saved)} if saved else {}),
                    seconds=round(elapsed, 1),
                    endMs=end,
                    windowMs=span,
                    segments=len(names),
                    files=len(files),
                    diskMiB=round(disk / 2**20, 2),
                    workerTreeMiB=round(rss / 2**20, 2),
                )
            )
            output.write_text(
                json.dumps(dict(complete=False, samples=samples), indent=2), "utf8"
            )
            if len(samples) % 4 == 1:
                print(samples[-1], flush=True)
            if elapsed >= seconds and end >= seconds * 1000:
                break
            if elapsed > seconds + 120:
                raise RuntimeError("recording fell behind")
        await host.call(41, liveId=live)
        assert not root.exists()
        await read(b, url, 403)
        if saved:
            assert (
                len(saved)
                == len(samples) * 2
                == len(list((folder / live / "clips").glob("*/clip.mp4")))
            )
            print("PASS saved and downloaded", len(saved), "unique clips")
        output.write_text(
            json.dumps(dict(complete=True, cleaned=True, samples=samples), indent=2),
            "utf8",
        )
        print("PASS real-time replay, 2 clients, retention, cleanup", len(samples))
    finally:
        await pc.close()
        for client in (host, b, c):
            await client.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        proc = psutil.Popen(
            [sys.executable, HERE / "win_worker.py"],
            stdin=-1,
            creationflags=subprocess.CREATE_NO_WINDOW,
            env=dict(
                os.environ,
                PLYT_DATA=folder,
                PLYT_INSTANCE="replay-test",
                PLYT_PORT=str(port),
                PLYT_LAN_ADDRESS="",
                PLYT_ORIGIN="http://localhost:5218",
            ),
        )
        try:
            multi = sys.argv[1] == "--multi"
            seconds = int(sys.argv[2] if multi else sys.argv[1])
            output = None if multi else Path(sys.argv[2])
            asyncio.run(run(Path(folder), port, seconds, output, proc))
        finally:
            proc.stdin.close()
            proc.wait(40)

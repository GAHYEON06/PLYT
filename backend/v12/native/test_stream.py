"""Isolated backend, two real v1.2 sessions and WebRTC playback."""

import asyncio, os, subprocess, tempfile, sys, socket
from app import App
from aiortc import RTCPeerConnection, RTCConfiguration, RTCSessionDescription
from test_native import game, tone
from publish import Client
from media import BIN, HIDDEN
import audioop


async def test(port):
    a, b = Client(port), Client(port)
    pc = RTCPeerConnection(RTCConfiguration(iceServers=[]))
    stop = asyncio.Event()
    task = None
    try:
        for _ in range(100):
            try:
                await a.call(
                    1,
                    dict(
                        email="alpha@example.org",
                        password="local-testing-124",
                        name="Alpha",
                    ),
                )
                break
            except OSError:
                await asyncio.sleep(0.2)
        user = await b.call(
            1,
            dict(email="bravo@example.org", password="local-testing-124", name="Bravo"),
        )
        r = (await a.call(14, dict(title="Native Lab")))["room"]["roomId"]
        await a.close()
        os.environ.update(PLYT_PORT=str(port), PLYT_WEB_PORT="5218")
        ui = App()
        ui.root.withdraw()
        a = ui.client
        ui.email.insert(0, "alpha@example.org")
        ui.password.insert(0, "local-testing-124")
        await ui.signin()
        assert ui.room.current() == 0 and ui.rooms[0]["roomId"] == r
        assert not ui.password.get()
        ui.root.destroy()
        print("PASS desktop login, password clearing and room selection")
        invitation = await a.call(
            24, dict(recipientId=user["me"]["user"]["userId"]), roomId=r
        )
        await b.call(
            26, dict(decision="accept"), invitationId=invitation["invitationId"]
        )
        async with game(os.getenv("PLYT_TEST_PROFILE")) as (source, hwnd):
            connected = asyncio.get_running_loop().create_future()

            def status(label, live):
                if not connected.done():
                    connected.set_result(live)

            task = asyncio.create_task(a.publish(r, source, stop, status))
            await asyncio.wait(
                [task, connected], timeout=25, return_when=asyncio.FIRST_COMPLETED
            )
            if task.done():
                await task
            live = connected.result()
            for kind in ("audio", "video"):
                pc.addTransceiver(kind, direction="recvonly")
            await pc.setLocalDescription(await pc.createOffer())
            answer = await b.call(38, dict(sdp=pc.localDescription.sdp), liveId=live)
            await pc.setRemoteDescription(
                RTCSessionDescription(sdp=answer["sdp"], type="answer")
            )
            tracks = {x.track.kind: x.track for x in pc.getReceivers()}

            async def collect(kind, n):
                result = []
                for _ in range(n):
                    f = await tracks[kind].recv()
                    if kind == "video":
                        result.append(
                            bytes(f.planes[0])[
                                f.planes[0].line_size * (f.height // 2) + f.width // 2
                            ]
                        )
                    else:
                        result.append(bytes(f.planes[0])[:3840])
                return result

            started = asyncio.get_running_loop().time()
            video, audio = await asyncio.wait_for(
                asyncio.gather(collect("video", 140), collect("audio", 245)), 20
            )
            elapsed = asyncio.get_running_loop().time() - started
            print(
                "source",
                source.profile,
                "video track",
                source.tracks[0].rate,
                "fps, sample duration",
                round(elapsed, 2),
            )
            peak = max(audio, key=lambda d: audioop.rms(d, 2))
            print(
                "WebRTC luma range",
                min(video),
                max(video),
                "440/880",
                round(tone(peak, 440)),
                round(tone(peak, 880)),
            )
            assert max(video) - min(video) > 100 and tone(peak, 440) > max(
                10, tone(peak, 880) * 4
            )
            assert (await b.call(35, liveId=live))["viewerCount"] == 1
            await a.call(5)
            await asyncio.sleep(2)
            print("PASS session refresh, native live and remote playback")
            for _ in range(40):
                try:
                    await b.call(52, liveId=live)
                    break
                except RuntimeError as exc:
                    if str(exc) != "REPLAY_NOT_READY":
                        raise
                    await asyncio.sleep(0.5)
            edit = await b.call(53, liveId=live)
            job = await b.call(
                55,
                dict(title="Native capture", startMs=0, endMs=1500),
                editId=edit["editId"],
            )
            for _ in range(60):
                job = await b.call(56, jobId=job["jobId"])
                if job["status"] in ("ready", "failed"):
                    break
                await asyncio.sleep(0.4)
            assert job["status"] == "ready", job["status"]
            print("PASS native replay and clip")
            import json
            from pathlib import Path

            encoder = json.loads(
                (Path(folder) / live / "live/encoder.json").read_text()
            )
            print("Recording", encoder)
            assert encoder["fps"] == source.tracks[0].rate
            stop.set()
            await task
            assert (await b.call(35, liveId=live))["state"] == "ended"
            print("PASS broadcast end")
    finally:
        stop.set()
        await pc.close()
        if task:
            await asyncio.gather(task, return_exceptions=True)
        await a.close()
        await b.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        proc = subprocess.Popen(
            [sys.executable, BIN.parents[1] / "win_worker.py"],
            stdin=-1,
            env=dict(
                os.environ,
                PLYT_INSTANCE="native-test",
                PLYT_PORT=str(port),
                PLYT_DATA=folder,
                PLYT_ORIGIN="http://localhost:5218",
            ),
            creationflags=HIDDEN,
        )
        try:
            asyncio.run(test(port))
        finally:
            proc.stdin.close()
            proc.wait(timeout=35)

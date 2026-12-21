"""Local PLYT v1.2 client. Credentials and session cookies stay in memory."""

import asyncio, contextlib, json, os, uuid
from pathlib import Path
import aiohttp
from aiortc import RTCPeerConnection, RTCConfiguration, RTCSessionDescription
from media import now

routes = json.loads((Path(__file__).resolve().parents[1] / "routes.json").read_text())


class Client:
    def __init__(self, port=None, web=None):
        self.base = (
            "http://127.0.0.1:"
            + str(int(port or os.getenv("PLYT_PORT", 18128)))
            + "/api/v1"
        )
        self.origin = "http://localhost:" + str(
            int(web or os.getenv("PLYT_WEB_PORT", 5218))
        )
        self.http = aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=35), cookie_jar=aiohttp.DummyCookieJar()
        )
        self.token = self.refresh = ""
        self.until = 0

    async def call(self, i, body=None, query=None, **params):
        if i > 6 and self.refresh and now() > self.until:
            await self.call(5)
        method, path, idem, _ = routes[str(i)]
        headers = {"Origin": self.origin, "Authorization": "Bearer " + self.token}
        if i == 37:
            headers["X-PLYT-FPS"] = str(self.fps)
        if idem:
            headers["Idempotency-Key"] = str(uuid.uuid4())
        if i == 5:
            headers["Cookie"] = "plyt=" + self.refresh
        async with self.http.request(
            method,
            self.base + path.format(**params),
            json=body,
            params=query,
            headers=headers,
            allow_redirects=False,
        ) as res:
            result = await res.json()
            if not result.get("ok"):
                raise RuntimeError(result["error"]["code"])
            data = result["data"]
            if "accessToken" in data:
                self.token = data["accessToken"]
                self.refresh = res.cookies["plyt"].value
                self.until = now() + data["expiresIn"] - 60
            return data

    async def close(self):
        if self.token:
            with contextlib.suppress(Exception):
                await asyncio.wait_for(self.call(6), 3)
        await self.http.close()

    async def publish(self, room, source, stop, status):
        live = None
        try:
            await source.start()
            video = source.tracks[0]
            self.fps = video.rate
            if stop.is_set():
                return
            live = (await self.call(34, roomId=room))["liveId"]
            retries = 0
            while not stop.is_set():
                pc = RTCPeerConnection(RTCConfiguration(iceServers=[]))
                cid = None
                try:
                    for track in source.tracks:
                        pc.addTrack(track)
                    await pc.setLocalDescription(await pc.createOffer())
                    answer = await self.call(
                        37, dict(sdp=pc.localDescription.sdp), liveId=live
                    )
                    cid = answer["connectionId"]
                    await pc.setRemoteDescription(
                        RTCSessionDescription(sdp=answer["sdp"], type="answer")
                    )
                    start = now()
                    sample = start
                    count = video.updated
                    detail = ""
                    last_report = None
                    while not stop.is_set():
                        source.check()
                        if pc.connectionState in ("closed", "failed"):
                            break
                        if pc.connectionState == "connected":
                            elapsed = now() - sample
                            if elapsed >= 2:
                                reports = await pc.getStats()
                                for report in reports.values():
                                    if (
                                        report.type == "remote-inbound-rtp"
                                        and report.kind == "video"
                                        and report.timestamp != last_report
                                    ):
                                        last_report = report.timestamp
                                        if source.profile.startswith("자동"):
                                            video.adapt(
                                                report.fractionLost / 256,
                                                report.roundTripTime or 0,
                                            )
                                detail = f" · 최대 {video.height}p · 새 화면 {(video.updated-count)/elapsed:.1f} fps"
                                sample, count = now(), video.updated
                            status("방송 중" + detail, live)
                            if now() > self.until:
                                await self.call(5)
                        elif now() - start > 12:
                            break
                        await asyncio.sleep(0.15)
                finally:
                    for s in pc.getSenders():
                        s.replaceTrack(None)
                    await pc.close()
                    if cid:
                        with contextlib.suppress(Exception):
                            await self.call(40, connectionId=cid)
                if stop.is_set():
                    break
                retries += 1
                if retries > 2:
                    raise RuntimeError("방송 연결을 복구할 수 없습니다.")
                status("재연결 중", live)
                await asyncio.sleep(1)
        finally:
            await source.close()
            if live:
                await self.call(41, liveId=live)

"""Isolated two-person API/WS/RTC integration, uses no existing accounts."""

import tempfile, os, asyncio, uuid, json, sys
from pathlib import Path

tmp = tempfile.TemporaryDirectory()
os.environ["PLYT_DATA"] = tmp.name
if os.getenv("PLYT_TEST_DB"):
    import re

    name = os.environ["PLYT_TEST_DB"]
    assert re.fullmatch("plyt_[a-f0-9]{32}", name)
    (Path(tmp.name) / "postgres.enabled").write_text(name, "ascii")
import server as s
from aiohttp import FormData, CookieJar
from unittest.mock import patch
from aiohttp.test_utils import TestClient, TestServer
from aiortc import VideoStreamTrack, AudioStreamTrack


class Camera(VideoStreamTrack):
    async def recv(self):
        frame = await super().recv()
        return frame


def shape(val, node):
    if "$ref" in node:
        node = s.spec["components"]["schemas"][node["$ref"].split("/")[-1]]
    if val is None and node.get("nullable"):
        return
    if "enum" in node:
        assert val in node["enum"], (val, node)
    if "properties" in node:
        assert not set(node.get("required", [])) - set(val), (
            list(val),
            node["required"],
        )
        assert not set(val) - set(node["properties"]), set(val) - set(
            node["properties"]
        )
        for k, v in val.items():
            shape(v, node["properties"][k])
    if "items" in node:
        for v in val:
            shape(v, node["items"])


async def run():
    seen = set()
    async with TestClient(
        TestServer(s.create()), cookie_jar=CookieJar(unsafe=True)
    ) as client:

        async def call(i, b=None, expected=None, **params):
            m, p, idem, code = s.routes[str(i)]
            h = {"Origin": s.BASE, "Authorization": "Bearer " + token}
            if idem:
                h["Idempotency-Key"] = s.uid()
            url = "/api/v1" + p.format(**params)
            if i == 52 and "offset" in params:
                url += "?offsetMs=" + str(params["offset"])
            if i == 84:
                url += "?type=" + params.get("kind","friends") + "&q=test"
            if i == 74:
                url += "?direction=following"
            async with client.request(
                m, url, headers=h, **({"data": b} if i == 47 else {"json": b})
            ) as res:
                raw = await res.text()
                assert res.status == int(expected or code), (i, res.status, raw[:300])
                if not expected:
                    seen.add(i)
                    shape(
                        json.loads(raw),
                        s.spec["paths"][p][m.lower()]["responses"][code]["content"][
                            "application/json"
                        ]["schema"],
                    )
                print(i, end=" ", flush=True)
                return json.loads(raw).get("data")

        token = ""
        with patch.dict(os.environ, PLYT_GOOGLE_ID="mock", PLYT_GOOGLE_SECRET="mock"):
            x = await call(3, dict(returnPath="/v1"), provider="google")
            with patch.object(
                s.oauth_flow, "exchange", return_value=("mock-id", "oauth@example.org")
            ):
                await call(4, dict(code="fake", state=x["state"]), provider="google")
        # TestServer uses HTTP. Send the Secure cookie explicitly in this isolated test.
        refresh = next(c.value for c in client.session.cookie_jar if c.key == "plyt")
        client.session.headers["Cookie"] = "plyt=" + refresh
        await call(5)
        client.session.headers.pop("Cookie")

        def reg(n):
            return dict(
                name="test" + n, email=n + "@example.org", password="temporary-only"
            )

        assert (await call(82, dict(name="testa")))["available"]
        a = await call(1, reg("a"))
        assert not (await call(82, dict(name="testa")))["available"]
        b = await call(1, reg("b"))
        A, B = a["me"]["user"]["userId"], b["me"]["user"]["userId"]
        token = a["accessToken"]
        await call(7)
        await call(80, dict(bio="hello"))
        await call(72, dict(following=True), userId=B)
        await call(78, userId=B)
        await call(74)
        friend = await call(76)
        await call(65)
        await call(49, {})
        await call(50)
        await call(88, dict(reset=True), slot="win")
        await call(88, dict(reset=False), expected=400, slot="win")
        async with client.get("/api/v1/images/cheer.png") as response:
            form = FormData()
            form.add_field("usage", "avatar")
            form.add_field(
                "file",
                await response.read(),
                filename="sample.png",
                content_type="image/png",
            )
            img = await call(47, form)
            await call(48, assetId=img["assetId"])
        o = (await call(14, dict(title="테스트")))["room"]
        r = {"roomId": o["roomId"]}
        c = {"conversationId": o["conversationId"]}
        await call(16, dict(title="수정"), **r)
        await call(15, **r)
        inv = await call(24, dict(recipientId=B), **r)
        assert (await call(24, dict(recipientId=B), **r))["invitationId"] == inv[
            "invitationId"
        ]
        assert len((await call(85, **r))["items"]) == 1
        await call(27, invitationId=inv["invitationId"])
        assert not (await call(85, **r))["items"]
        url = (await call(23, **r))["url"]
        token = b["accessToken"]
        await call(77, dict(token=friend["url"].split("=")[-1]))
        await call(15, expected=403, **r)
        for _ in range(2):
            assert (await call(83, dict(token=url.split("=")[-1])))["memberCount"] == 1
        await call(25, dict(token=url.split("=")[-1]))
        await call(83, dict(token=url.split("=")[-1]), expected=410)
        await call(72, dict(following=True), userId=A)
        await call(75)
        assert (await call(84))["items"][0]["userId"] == A
        await call(30, dict(userId=A))
        await call(29)
        await call(22, **r)
        for i in [8, 9, 10, 11, 58, 66]:
            await call(i)
        notes = await call(12)
        await call(13, notificationId=notes["items"][0]["notificationId"])
        ticket = await call(81)
        ws = await client.ws_connect("/ws/v1")

        async def send(t, p):
            await ws.send_json(dict(type=t, payload=p, clientEventId=s.uid()))
            return (await ws.receive_json(timeout=5))["type"]

        assert (
            await send("session.auth", dict(ticket=ticket["ticket"])) == "session.ready"
        )
        assert (
            await send(
                "subscription.add",
                dict(topic="conversation", resourceId=c["conversationId"]),
            )
            == "subscription.ready"
        )
        msg = dict(clientEventId=s.uid(), text="test")
        await call(32, msg, **c)
        assert (await ws.receive_json(timeout=5))["type"] == "message.created"
        await call(32, msg, **c)
        assert len((await call(31, **c))["items"]) == 1
        await call(33, dict(lastReadSeq=1), **c)
        await ws.close()
        token = a["accessToken"]
        assert (await call(31, **c))["readers"] == [dict(userId=B, lastReadSeq=1)]
        l = {"liveId": (await call(34, **r))["liveId"]}
        await call(35, **l)
        await call(36, **l)
        await call(51, dict(enabled=True), **l)
        peers = []

        async def rtc(i, **extra):
            pc = s.RTCPeerConnection(s.RTCConfiguration(iceServers=[]))
            peers.append(pc)
            if i == 37:
                pc.addTrack(Camera())
                pc.addTrack(AudioStreamTrack())
            else:
                pc.addTransceiver("video", direction="recvonly")
                pc.addTransceiver("audio", direction="recvonly")
            await pc.setLocalDescription(await pc.createOffer())
            z = await call(i, dict(sdp=pc.localDescription.sdp, **extra), **l)
            await pc.setRemoteDescription(
                s.RTCSessionDescription(sdp=z["sdp"], type="answer")
            )
            return z["connectionId"]

        await rtc(37)
        token = b["accessToken"]
        second = await call(86, dict(title="second"), **l)
        sid = second["streamId"]
        await call(86, {}, expected=409, **l)
        await rtc(37, streamId=sid)
        assert len((await call(35, **l))["streams"]) == 2
        await call(41, expected=409, **l)
        await call(43, dict(text="test"), expected=409, **l)
        token = a["accessToken"]
        await call(87, expected=403, streamId=sid, **l)
        mission = await call(43, dict(text="B에게", streamId=sid), **l)
        await call(
            44,
            dict(decision="accept", version=1),
            missionId=mission["missionId"],
            expected=403,
        )
        await rtc(38, streamId=sid)
        await asyncio.wait_for(peers[-1].getReceivers()[0].track.recv(), 10)
        token = b["accessToken"]
        await call(
            44, dict(decision="accept", version=1), missionId=mission["missionId"]
        )
        await call(
            45, dict(result="failure", version=2), missionId=mission["missionId"]
        )
        assert not (await call(87, streamId=sid, **l))["liveEnded"]
        assert (await call(35, **l))["state"] == "live"
        conn = await rtc(38)
        await call(39, **l)
        ws = await client.ws_connect("/ws/v1")
        assert (
            await send("session.auth", dict(ticket=(await call(81))["ticket"]))
            == "session.ready"
        )
        assert (
            await send("subscription.add", dict(topic="live", resourceId=l["liveId"]))
            == "subscription.ready"
        )
        sid = s.uid()
        assert (
            await send(
                "drawing.stroke",
                dict(
                    **l,
                    strokeId=sid,
                    points=[dict(x=0.1, y=0.2), dict(x=0.5, y=0.3)],
                    color="#abcdef",
                    width=3
                ),
            )
            == "ack"
        )
        assert (await ws.receive_json(timeout=5))["type"] == "drawing.created"
        assert await send("drawing.remove", dict(**l, strokeId=sid)) == "ack"
        assert (await ws.receive_json(timeout=5))["type"] == "drawing.removed"
        await ws.close()
        m = await call(43, dict(text="test"), **l)
        await call(42, **l)
        await call(46, dict(message="hi"), **l)
        token = a["accessToken"]
        await call(44, dict(decision="accept", version=1), missionId=m["missionId"])
        token = b["accessToken"]
        await call(
            45,
            dict(result="success", version=2),
            expected=403,
            missionId=m["missionId"],
        )
        token = a["accessToken"]
        await call(45, dict(result="success", version=2), missionId=m["missionId"])
        token = b["accessToken"]
        for _ in range(60):
            if (s.ROOT / l["liveId"] / "live/segments.json").exists():
                break
            await asyncio.sleep(0.5)
        replay = await call(52, **l)
        for invalid in ["-1", "1.5", "x", "", "9" * 30]:
            await call(52, offset=invalid, expected=400, **l)
        for outside in [120001, 120000]:
            await call(52, offset=outside, expected=416, **l)
        await call(52, offset=replay["latestMs"] - replay["earliestMs"], **l)
        path = replay["playlistUrl"].split("/api/v1/")[1]
        async with client.get("/api/v1/" + path) as response:
            assert response.status == 200
            assert "#EXTINF:" in await response.text()
        async with client.get(
            "/api/v1/" + path.replace("index.m3u8", "99999999.ts")
        ) as response:
            assert response.status == 410
        with patch.object(
            s.pipeline, "begin", side_effect=OSError(28, "test disk full")
        ):
            await call(53, expected=507, **l)
        with patch.object(s.pipeline, "begin", side_effect=FileNotFoundError()):
            await call(53, expected=409, **l)
        spare = await call(53, **l)
        await call(54, editId=spare["editId"])
        edit = await call(53, **l)
        with patch.object(
            s.pipeline, "extract", side_effect=ValueError("simulated failure")
        ):
            job = await call(
                55,
                dict(title="test", startMs=0, endMs=1500, includeEffects=True),
                editId=edit["editId"],
            )
            await asyncio.sleep(0.2)
        retried = await call(57, jobId=job["jobId"])
        assert retried["jobId"] != job["jobId"]
        duplicate = await call(57, jobId=job["jobId"])
        assert duplicate["jobId"] == retried["jobId"]
        duplicate = await call(
            55,
            dict(title="test", startMs=0, endMs=1500, includeEffects=True),
            editId=edit["editId"],
        )
        assert duplicate["jobId"] == retried["jobId"]
        job = retried
        for _ in range(50):
            job = await call(56, jobId=job["jobId"])
            if job["status"] in ("failed", "ready"):
                break
            await asyncio.sleep(0.4)
        h = dict(clipId=job["clipId"])
        media = s.pipeline.probe(Path(s.D["clips"][h["clipId"]]["_path"]) / "clip.mp4")
        assert {x["codec_type"] for x in media} == {"video", "audio"}
        await call(62, expected=403, **h)
        await call(59, dict(visibility="public"), **h)
        original = token
        token = a["accessToken"]
        await call(84, kind="clips")
        await call(84, kind="clips")
        assert not (await call(8))["trendingClips"]
        token = b["accessToken"]
        await call(84, kind="clips")
        assert (await call(8))["trendingClips"] == ["test"]
        token = original
        await call(61, h, **r)
        link = await call(62, **h)
        await call(64, dict(token=link["url"].split("=")[-1]))
        await call(63, shareId=link["shareId"], **h)
        await call(64, dict(token=link["url"].split("=")[-1]), expected=404)
        playback = await call(67, **h)
        path = playback["playbackUrl"].removeprefix(s.BASE)
        async with client.get(path) as response:
            assert response.status == 200 and b"ftyp" in (await response.read())[:32]
        async with client.get(path, headers={"Range": "bytes=0-15"}) as response:
            assert response.status == 206 and len(await response.read()) == 16
        author_id = playback["clip"]["author"]["userId"]
        assert (await call(78, userId=author_id))["totalViews"] == 1
        assert (await call(67, **h))["clip"]["viewCount"] == 1
        await call(68, dict(liked=True), **h)
        k = await call(70, dict(text="hi"), **h)
        await call(69, **h)
        if os.getenv("PLYT_TEST_SQLITE"):
            import sqlite3

            with sqlite3.connect(os.environ["PLYT_TEST_SQLITE"]) as dest:
                s.db.backup(dest)
            dest.close()
        await call(71, commentId=k["commentId"])
        await call(79, userId=B)
        await call(60, **h)
        assert not (await call(8))["trendingClips"]
        assert (await call(78, userId=author_id))["totalViews"] == 0
        async with client.get(path) as response:
            assert response.status == 404
        await call(40, connectionId=conn)
        token = a["accessToken"]
        await call(41, **l)
        for pc in peers:
            await pc.close()
        await call(28, userId=B, **r)
        inv = await call(24, dict(recipientId=B), **r)
        token = b["accessToken"]
        await call(26, dict(decision="accept"), invitationId=inv["invitationId"])
        token = a["accessToken"]
        await call(17, dict(userId=B), **r)
        token = b["accessToken"]
        await call(17, dict(userId=A), **r)
        token = a["accessToken"]
        await call(28, userId=B, **r)
        await call(19, **r)
        await call(20)
        await call(21, **r)
        await call(18, {}, **r)
        report = dict(reason="content", detail="test")
        assert (await call(89, report, userId=B))["received"]
        await call(89, report, userId=A, expected=400)
        await call(89, dict(reason="invalid", detail=""), userId=B, expected=400)
        await call(73, dict(blocked=True), userId=B)
        await call(6)
        await call(2, dict(email=reg("a")["email"], password=reg("a")["password"]))
        fresh = await call(1, reg("withdraw"))
        token = fresh["accessToken"]
        who = fresh["me"]["user"]["userId"]
        await call(90, dict(confirmUserId=who), expected=403)
        refresh = next(c.value for c in client.session.cookie_jar if c.key == "plyt")
        client.session.headers["Cookie"] = "plyt=" + refresh
        await call(90, dict(confirmUserId=A), expected=403)
        await call(90, dict(confirmUserId=who))
        await call(7, expected=401)
        assert seen == set(range(1, 91))
        print("PASS", len(seen), "missing", set(range(1, 91)) - seen)


try:
    asyncio.run(run())
finally:
    s.db.close()
    tmp.cleanup()

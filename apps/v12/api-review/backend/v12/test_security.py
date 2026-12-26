"""Isolated access-policy tests using temporary accounts and media."""

import asyncio, os, tempfile, io, logging, hashlib, time
from pathlib import Path
from aiohttp import FormData, WSMsgType
from aiohttp.test_utils import TestServer, TestClient


async def run(s):
    from plyt.common import digest, at
    from plyt.runtime import tickets, rates
    from plyt.security import audit
    from plyt import auth
    from plyt.assets import validate_image
    from PIL import Image

    log = io.StringIO()
    sink = logging.StreamHandler(log)
    audit.addHandler(sink)
    audit.setLevel(logging.INFO)
    token = ""
    async with TestClient(TestServer(s.create())) as client:

        async def call(i, body=None, expected=None, headers=None, **params):
            method, path, idem, status = s.routes[str(i)]
            h = {"Origin": s.BASE}
            if token:
                h["Authorization"] = "Bearer " + token
            if idem:
                h["Idempotency-Key"] = s.uid()
            h.update(headers or {})
            data = (
                {} if body is None else ({"data": body} if i == 47 else {"json": body})
            )
            async with client.request(
                method, "/api/v1" + path.format(**params), headers=h, **data
            ) as r:
                assert r.status == int(expected or status), (i, r.status)
                assert (
                    "no-store" in r.headers["Cache-Control"]
                    and r.headers["X-Content-Type-Options"] == "nosniff"
                )
                if r.status == 429:
                    assert "Retry-After" in r.headers
                return (await r.json()).get("data"), r.cookies

        async def read(url, status):
            async with client.get(url.removeprefix(s.BASE)) as r:
                assert r.status == status, (status, r.status)
                await r.read()

        credentials = dict(email="test@example.org", password="local-only-test")
        response, _ = await call(1, dict(credentials, name="Temp"))
        u = response["me"]["user"]["userId"]
        user = s.D["users"][u]
        assert user["_scryptV"] == 2
        user.pop("_scryptV")
        user["_hash"] = hashlib.scrypt(
            credentials["password"].encode(),
            salt=user["_salt"].encode(),
            n=16384,
            r=8,
            p=1,
        ).hex()
        response, cookies = await call(2, credentials)
        token = response["accessToken"]
        refresh = cookies["plyt"].value
        assert (
            user["_scryptV"] == 2
            and cookies["plyt"]["httponly"]
            and cookies["plyt"]["secure"]
        )
        await call(7, headers={"Origin": "https://other.invalid"}, expected=403)
        await call(7, headers={"Authorization": token}, expected=401)
        await call(2, dict(credentials, password="x" * 66000), expected=413)
        form = FormData()
        form.add_field("usage", "avatar")
        form.add_field(
            "file", b"\x89PNGinvalid", filename="test.png", content_type="image/png"
        )
        await call(47, form, expected=415)
        for fmt in ["JPEG", "PNG", "WEBP"]:
            buf = io.BytesIO()
            Image.new("RGB", (4, 4), "red").save(buf, fmt)
            validate_image(buf.getvalue())
        print("PASS password upgrade, cookie flags, origin, header, body and images")
        k = s.uid()
        for name in ("clip.mp4", "thumbnail.jpg"):
            (s.ROOT / name).write_bytes(b"fixture")
        s.D["clips"][k] = dict(
            clipId=k,
            _owner=u,
            _path=str(s.ROOT),
            _room=s.uid(),
            _likes={},
            _comments={},
            visibility="public",
        )
        playback, _ = await call(67, clipId=k)
        url = playback["playbackUrl"]
        await read(url, 200)
        for expire in (False, True):
            share, _ = await call(62, clipId=k)
            raw = share["url"].split("=")[-1]
            shared, _ = await call(64, dict(token=raw))
            thumbnail = shared["clip"]["thumbnailUrl"]
            await read(thumbnail, 200)
            if expire:
                s.D["shares"][digest(raw)]["expiresAt"] = at(-1)
            else:
                await call(63, clipId=k, shareId=share["shareId"])
            await read(thumbnail, 404)
            await read(shared["playbackUrl"], 404)
        print("PASS revoke and expiry for both thumbnail and playback")
        ticket = (await call(81))[0]["ticket"]
        old = token
        new, _ = await call(5, headers={"Cookie": "plyt=" + refresh})
        token = new["accessToken"]
        assert ticket not in tickets
        await call(7, headers={"Authorization": "Bearer " + old}, expected=401)
        await call(5, headers={"Cookie": "plyt=" + refresh}, expected=401)
        await read(url, 200)

        async def connect():
            t = (await call(81))[0]["ticket"]
            ws = await client.ws_connect("/ws/v1", origin=s.BASE)
            await ws.send_json(dict(type="session.auth", payload=dict(ticket=t)))
            assert (await ws.receive_json())[
                "type"
            ] == "session.ready" and t not in tickets
            return ws

        ws = await connect()
        await ws.send_json(
            dict(
                type="subscription.add",
                clientEventId=s.uid(),
                payload=dict(topic="personal", resourceId=s.uid()),
            )
        )
        assert (await ws.receive_json())["type"] == "error"
        s.D["sessions"][digest(token)]["until"] = time.time() - 1
        assert (await ws.receive(timeout=5)).type == WSMsgType.CLOSE
        await ws.close()
        await call(7, expected=401)
        await auth.revoke(digest(token))
        await read(url, 404)
        token = (await call(2, credentials))[0]["accessToken"]
        url = (await call(67, clipId=k))[0]["playbackUrl"]
        ws = await connect()
        ticket = (await call(81))[0]["ticket"]
        await call(6)
        assert (
            await ws.receive(timeout=5)
        ).type == WSMsgType.CLOSE and ticket not in tickets
        await ws.close()
        await read(url, 404)
        await call(7, expected=401)
        print(
            "PASS rotation, subscriptions, idle expiry, logout, ticket and media invalidation"
        )
        token = (await call(2, credentials))[0]["accessToken"]
        ws = await connect()
        rates[("ws", u)].extend([time.time()] * 60)
        await ws.send_json(
            dict(
                type="subscription.add",
                clientEventId=s.uid(),
                payload=dict(topic="personal", resourceId=u),
            )
        )
        assert (await ws.receive(timeout=4)).type == WSMsgType.CLOSE
        await ws.close()
        s.D["clips"][k]["visibility"] = "private"
        token = (
            await call(
                1,
                dict(name="Other", email="other@example.org", password="another-test"),
            )
        )[0]["accessToken"]
        await call(67, clipId=k, expected=404)
        await call(62, clipId=k, expected=404)
        print("PASS WebSocket budget and private clip isolation")
        rates[("login", digest(credentials["email"]), "127.0.0.1")].extend(
            [time.time()] * 8
        )
        await call(2, credentials, expected=429)
        assert "status=429" in log.getvalue()
        for value in [old, token, refresh, raw, url, ticket, *credentials.values()]:
            assert value not in log.getvalue()
        print("PASS rate limit, metadata-only audit")
    audit.removeHandler(sink)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as root:
        os.environ["PLYT_DATA"] = root
        import server

        try:
            asyncio.run(run(server))
        finally:
            server.db.close()

"""No external listener, DNS lookup or external provider access."""

import asyncio, os, secrets, tempfile
from unittest.mock import patch
from aiohttp.test_utils import TestClient, TestServer


async def test():
    import public_site as site

    assert "PLYT_PUBLIC_HOST" in site.problems()
    host = "play.example.test"
    origin = "https://" + host
    key = secrets.token_urlsafe(36)
    os.environ.update(
        PLYT_PUBLIC_HOST=host,
        PLYT_PROXY_KEY=key,
        PLYT_STUN_URLS="stun:stun.example.test:3478",
        PLYT_TURN_URLS="turn:relay.example.test:3478?transport=udp",
        PLYT_TURN_SECRET=secrets.token_urlsafe(36),
    )
    assert site.problems() == ["PostgreSQL"], site.problems()
    with patch.object(site, "problems", return_value=[]):
        app = site.create()
    import server
    from plyt.rtc import ice, RTCIceServer

    try:
        config = ice("fixture")
        assert (
            len(config) == 2
            and config[1]["credential"] != os.environ["PLYT_TURN_SECRET"]
        )
        for row in config:
            RTCIceServer(**row)
        h = {
            "Host": host,
            "X-Plyt-Proxy": key,
            "X-Plyt-Client": "192.0.2.1",
            "Origin": origin,
        }
        async with TestClient(TestServer(app)) as c:

            async def check(path, status, headers=h):
                async with c.get(path, headers=headers) as r:
                    assert r.status == status, (path, r.status)
                    return await r.text()

            await check("/v1", 403, {})
            await check("/v1", 403, {**h, "Origin": "https://other.example.test"})
            await check("/api/v1/health", 404)
            await check("/ws/v1/desktop", 404)
            await check("/api/v1/me", 401)
            assert 'id="root"' in await check("/v1", 200)
            assert 'id="root"' in await check("/auth/callback/google", 200)
            async with c.post(
                "/api/v1/auth/register",
                headers=h,
                json=dict(
                    name="Demo", email="demo@example.org", password="temporary-only"
                ),
            ) as r:
                assert r.status == 201, r.status
                token = (await r.json())["data"]["accessToken"]
            async with c.post(
                "/api/v1/realtime/tickets",
                headers={**h, "Authorization": "Bearer " + token},
            ) as r:
                ticket = (await r.json())["data"]["ticket"]
            ws = await c.ws_connect("/ws/v1", headers=h)
            await ws.send_json(dict(type="session.auth", payload=dict(ticket=ticket)))
            assert (await ws.receive_json(timeout=4))["type"] == "session.ready"
            await ws.close()
            print(
                "PASS local proxy gate, frontend, OAuth route, API, WebSocket, ICE settings"
            )
    finally:
        server.db.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["PLYT_DATA"] = tmp
        os.environ.pop("PLYT_PUBLIC_HOST", None)
        asyncio.run(test())

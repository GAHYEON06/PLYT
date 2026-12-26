"""Loopback-only synthetic identity providers and isolated PLYT for browser tests."""

import asyncio, os, tempfile, sys, hashlib, base64, secrets
from pathlib import Path
from urllib.parse import urlencode


async def run():
    from aiohttp import web
    import server, oauth_keys, oauth_flow

    origin = server.BASE
    app = server.create()
    dist = Path(__file__).resolve().parents[3] / "PLYT-front/frontend/dist"
    codes = {}
    for provider in oauth_flow.providers:
        oauth_keys.write(provider, ["fake-" + provider, "test-only"])
        assert oauth_keys.read(provider) == ["fake-" + provider, "test-only"]
        assert b"test-only" not in oauth_keys.location(provider).read_bytes()
        oauth_flow.providers[provider] = tuple(
            origin + "/mock/" + provider + "/" + op
            for op in ("authorize", "token", "profile")
        )

    async def mock(req):
        provider = req.match_info["provider"]
        op = req.match_info["op"]
        if op == "authorize":
            q = req.query
            assert q["client_id"] == "fake-" + provider and "client_secret" not in q
            assert q["redirect_uri"] == origin + "/auth/callback/" + provider
            assert q["code_challenge_method"] == "S256"
            code = secrets.token_urlsafe(24)
            codes[code] = dict(q)
            raise web.HTTPFound(
                q["redirect_uri"] + "?" + urlencode(dict(code=code, state=q["state"]))
            )
        if op == "token":
            form = await req.post()
            assert form["client_secret"] == "test-only"
            challenge = (
                base64.urlsafe_b64encode(
                    hashlib.sha256(form["code_verifier"].encode()).digest()
                )
                .rstrip(b"=")
                .decode()
            )
            original = codes.pop(form["code"])
            assert (
                original["code_challenge"] == challenge
                and original["redirect_uri"] == form["redirect_uri"]
            )
            return web.json_response(dict(access_token="test-access"))
        assert req.headers["Authorization"] == "Bearer test-access"
        if provider == "google":
            return web.json_response(
                dict(sub="test-google", email="lab@example.org", email_verified=True)
            )
        return web.json_response(
            dict(
                id=98765,
                kakao_account=dict(
                    email="lab@example.org", is_email_verified=True, is_email_valid=True
                ),
            )
        )

    app.router.add_route("*", "/mock/{provider}/{op}", mock)
    if not (server.HERE / "dist/index.html").exists():

        async def index(req):
            return web.FileResponse(dist / "index.html")

        app.router.add_get("/v1", index)
        app.router.add_get("/auth/callback/{provider}", index)
        app.router.add_static("/assets/", dist / "assets")
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 15229).start()
    print("READY", flush=True)
    await asyncio.to_thread(sys.stdin.readline)
    await runner.cleanup()
    server.db.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as root:
        os.environ.update(PLYT_DATA=root, PLYT_ORIGIN="http://localhost:15229")
        for provider in ("GOOGLE", "KAKAO"):
            for part in ("ID", "SECRET"):
                os.environ.pop("PLYT_" + provider + "_" + part, None)
        asyncio.run(run())

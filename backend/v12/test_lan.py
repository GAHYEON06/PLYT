"""Read-only live LAN checks. No account creation, no disabled TLS checks."""

import asyncio, ssl, re, sys
from aiohttp import ClientSession, CookieJar
from windows_runtime import ROOT


async def main():
    folder = ROOT / "lan"
    link = re.search(
        r'href="(https://[^"]+)/pair#join=([^"]+)"',
        (folder / "join.html").read_text("utf8"),
    )
    origin, token = link.groups()
    sslctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    sslctx.load_verify_locations(cadata=(folder / "PLYT-LAN.cer").read_bytes())
    async with ClientSession(cookie_jar=CookieJar(unsafe=True)) as client:

        async def check(method, path, status, source=origin, **kw):
            async with client.request(
                method,
                origin + path,
                headers={"Origin": source},
                ssl=sslctx,
                allow_redirects=False,
                **kw
            ) as res:
                assert res.status == status, (path, res.status, status)
                return await res.text()

        await check("GET", "/api/v1/me", 403)
        await check("GET", "/ws/v1", 403)
        await check("POST", "/pair", 403, data="invalid")
        await check("POST", "/pair", 403, source="https://other.invalid", data=token)
        print(
            "PASS trusted TLS, unpaired device blocked, invalid token and cross-origin denied"
        )
        await check("POST", "/pair", 200, data=token)
        html = await check("GET", "/v1", 200)
        assert 'id="root"' in html
        await check("GET", "/api/v1/me", 401)
        await check("GET", "/api/v1/health", 404)
        await check("GET", "/server.pem", 404)
        await check("GET", "/api/v1/me", 403, source="https://other.invalid")
        print(
            "PASS",
            origin,
            "paired UI, login required, local files and supervisor private",
        )


if __name__ == "__main__":
    asyncio.run(main())

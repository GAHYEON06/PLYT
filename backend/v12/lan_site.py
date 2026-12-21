"""Opt-in LAN transport sharing the original API, sessions and media handlers."""

import ipaddress, secrets, time, json, os, asyncio
import qrcode
from aiohttp import web
from lan_tls import certificates
from windows_runtime import ROOT, FRONT
from plyt.config import BASE

JOIN = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1">
<title>PLYT 연결</title><body style="background:#111726;color:white;font:18px system-ui;padding:8vw">
<h1>PLYT</h1><p id=message>서버 PC의 접속 QR 코드를 스캔하세요.</p>
<script>
const token=new URLSearchParams(location.hash.slice(1)).get('join');
history.replaceState(null,'','/pair');
if(token)fetch('/pair',{method:'POST',body:token}).then(r=>{
 if(r.ok)location.replace('/v1');
 else document.getElementById('message').textContent='연결 코드가 만료됐어요. 서버 PC에서 새 QR을 확인하세요.';
});
</script>"""


class Lan:
    def __init__(self, address, port, folder=None):
        self.interface = ipaddress.IPv4Interface(address)
        self.ip = str(self.interface.ip)
        self.port = int(port)
        self.host = f"{self.ip}:{self.port}"
        self.origin = "https://" + self.host
        self.folder = folder or ROOT / "lan"
        self.ssl, self.fingerprint = certificates(self.folder, self.ip)
        self.dist = FRONT / "dist"
        if not (self.dist / "index.html").is_file():
            raise RuntimeError("Build frontend first")
        self.sessions = {}
        self.rotate()

    def rotate(self):
        self.token = secrets.token_urlsafe(32)
        self.deadline = time.monotonic() + 600
        url = self.origin + "/pair#join=" + self.token
        qr = qrcode.QRCode(border=4)
        qr.add_data(url)
        m = qr.get_matrix()
        path = "".join(
            f"M{x} {y}h1v1h-1z"
            for y, row in enumerate(m)
            for x, v in enumerate(row)
            if v
        )
        page = f"""<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=30>
<title>PLYT · 기기 연결</title><style>body{{background:#101725;color:#f0f6ff;font:17px system-ui;max-width:600px;margin:4vh auto}}svg{{background:white;width:320px}}code{{overflow-wrap:anywhere;color:#99e9db}}</style>
<h1>PLYT · 기기 연결</h1><p>같은 네트워크에서 공개 인증서 PLYT-LAN.cer를 먼저 확인하고 신뢰한 후 스캔하세요.</p>
<svg viewBox="0 0 {len(m)} {len(m)}" shape-rendering="crispEdges"><path d="{path}"/></svg>
<p><a style="color:white" href="{url}">연결 링크</a> · {self.origin}/v1 · QR 유효 시간 최대 10분</p><p>신뢰하는 기기에서만 사용하세요. 기기 연결 후 계정 로그인이 필요합니다.</p>
<p>인증서 SHA-256</p><code>{self.fingerprint}</code>"""
        target = self.folder / "join.html"
        temp = target.with_suffix(".tmp")
        temp.write_text(page, "utf8")
        temp.replace(target)

    async def renew(self):
        while True:
            await asyncio.sleep(590)
            self.rotate()

    @web.middleware
    async def guard(self, req, handler):
        if not req.secure:
            return await handler(req)
        if (
            req.host != self.host
            or ipaddress.ip_address(req.remote) not in self.interface.network
        ):
            raise web.HTTPForbidden()
        if req.headers.get("Origin", self.origin) != self.origin:
            raise web.HTTPForbidden()
        if req.method not in ("HEAD", "GET") or req.path == "/ws/v1":
            if req.headers.get("Origin") != self.origin:
                raise web.HTTPForbidden()
        if req.path == "/pair" and req.method == "GET":
            return web.Response(
                text=JOIN,
                content_type="text/html",
                headers={"Cache-Control": "no-store"},
            )
        if req.path == "/pair" and req.method == "POST":
            if not req.content_length or req.content_length > 100:
                raise web.HTTPForbidden()
            token = await req.read()
            now = time.monotonic()
            if now >= self.deadline or not secrets.compare_digest(
                token, self.token.encode()
            ):
                raise web.HTTPForbidden()
            self.sessions = {k: v for k, v in self.sessions.items() if v > now}
            if len(self.sessions) >= 32:
                raise web.HTTPTooManyRequests()
            session = secrets.token_urlsafe(32)
            self.sessions[session] = now + 28800
            res = web.Response(text="OK")
            res.set_cookie(
                "__Host-plyt-device",
                session,
                secure=True,
                httponly=True,
                samesite="Strict",
                path="/",
                max_age=28800,
            )
            return res
        if (
            self.sessions.get(req.cookies.get("__Host-plyt-device"), 0)
            <= time.monotonic()
        ):
            raise web.HTTPForbidden(text="서버 PC의 접속 QR을 먼저 스캔하세요.")
        if req.path in ("/", "/v1") and req.method == "GET":
            return web.FileResponse(
                self.dist / "index.html", headers={"Cache-Control": "no-store"}
            )
        if req.path in ("/api/v1/health",) or not req.path.startswith(
            ("/api/v1/", "/assets/", "/ws/v1")
        ):
            raise web.HTTPNotFound()
        req["plyt_origin"] = self.origin
        return await handler(req)

    def install(self, app):
        app.middlewares.append(self.guard)
        app["lan_origin"] = self.origin
        app.router.add_static("/assets/", self.dist / "assets", follow_symlinks=False)

        async def maintain(app):
            job = asyncio.create_task(self.renew())
            try:
                yield
            finally:
                job.cancel()
                await asyncio.gather(job, return_exceptions=True)
                (self.folder / "join.html").unlink(missing_ok=True)

        app.cleanup_ctx.append(maintain)

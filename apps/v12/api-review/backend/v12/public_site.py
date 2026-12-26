"""Dedicated production web entry point behind a same-host HTTPS proxy."""

import os, re, ipaddress, hmac, sys
from pathlib import Path
from aiohttp import web
from windows_runtime import FRONT, ROOT


def problems():
    errors = []
    domain = os.getenv("PLYT_PUBLIC_HOST", "")
    if not re.fullmatch(
        r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", domain
    ):
        errors.append("PLYT_PUBLIC_HOST")
    if not re.fullmatch("[A-Za-z0-9_-]{32,128}", os.getenv("PLYT_PROXY_KEY", "")):
        errors.append("PLYT_PROXY_KEY")
    if len(os.getenv("PLYT_TURN_SECRET", "")) < 32:
        errors.append("PLYT_TURN_SECRET")
    for name, scheme in (("PLYT_TURN_URLS", "turns?"), ("PLYT_STUN_URLS", "stun")):
        urls = os.getenv(name, "")
        if not urls and scheme == "stun":
            continue
        for url in urls.split(","):
            m = re.fullmatch(
                scheme + r":[a-zA-Z0-9.-]+:([0-9]{1,5})(?:\?transport=(?:tcp|udp))?",
                url.strip(),
            )
            if not m or not 1 <= int(m[1]) <= 65535:
                errors.append(name)
                break
    if not (ROOT / "postgres.enabled").is_file():
        errors.append("PostgreSQL")
    if not (FRONT / "dist/index.html").is_file():
        errors.append("frontend build")
    return errors


@web.middleware
async def edge(req, handler):
    if req.remote != "127.0.0.1" or req.host != os.environ["PLYT_PUBLIC_HOST"]:
        raise web.HTTPForbidden()
    key = req.headers.get("X-Plyt-Proxy", "")
    if not key.isascii() or not hmac.compare_digest(key, os.environ["PLYT_PROXY_KEY"]):
        raise web.HTTPForbidden()
    origin = "https://" + req.host
    if req.headers.get("Origin", origin) != origin or (
        (req.method not in ("GET", "HEAD") or req.path.startswith("/ws/"))
        and req.headers.get("Origin") != origin
    ):
        raise web.HTTPForbidden()
    try:
        ip = str(ipaddress.ip_address(req.headers.get("X-Plyt-Client", "")))
    except ValueError:
        raise web.HTTPForbidden()
    if req.path.startswith(("/api/v1/desktop/", "/ws/v1/desktop", "/api/v1/health")):
        raise web.HTTPNotFound()
    headers = req.headers.copy()
    headers.popall("X-Plyt-Proxy")
    clone = req.clone(remote=ip, scheme="https", headers=headers)
    clone["plyt_origin"] = origin
    return await handler(clone)


def create():
    errors = problems()
    if errors:
        raise RuntimeError("Missing or invalid: " + ", ".join(errors))
    os.environ["PLYT_ORIGIN"] = "https://" + os.environ["PLYT_PUBLIC_HOST"]
    import server

    if server.BASE != os.environ["PLYT_ORIGIN"]:
        raise RuntimeError("Origin mismatch")
    app = server.create(dist=FRONT / "dist")
    app.middlewares.insert(0, edge)
    return app


if __name__ == "__main__":
    if sys.argv[1:] == ["check"]:
        errors = problems()
        print(
            "Missing or invalid: " + ", ".join(errors)
            if errors
            else "Local settings ready. DNS, TLS and TURN connectivity not checked."
        )
        sys.exit(bool(errors))
    if sys.argv[1:] != ["serve"]:
        sys.exit("Use check or serve")
    web.run_app(create(), host="127.0.0.1", port=18129, access_log=None)

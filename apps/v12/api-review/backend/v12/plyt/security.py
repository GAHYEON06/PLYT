"""Shared request limits, session checks and metadata-only security events."""

import logging, time, sys
from contextvars import ContextVar
from aiohttp import web
from .common import Failure, uid
from .database import D
from .runtime import throttle

principal = ContextVar("media_session", default=None)
audit = logging.getLogger("plyt.security")
audit.setLevel(logging.INFO)
if not audit.handlers:
    sink = logging.StreamHandler(sys.stderr)
    sink.setFormatter(logging.Formatter("%(asctime)s security %(message)s"))
    audit.addHandler(sink)
audit.propagate = False


def active(key):
    s = D["sessions"].get(key, {})
    return min(s.get("until", 0), s.get("expiry", 0)) > time.time()


def denied(status):
    return web.json_response(
        dict(ok=False, requestId=uid(), error=dict(code=status, message=status)),
        status={
            "RATE_LIMITED": 429,
            "FILE_TOO_LARGE": 413,
            "INVALID_INPUT": 400,
            "FORBIDDEN": 403,
        }[status],
        headers={"Retry-After": "10"} if status == "RATE_LIMITED" else {},
    )


@web.middleware
async def guard(req, handler):
    api = req.path.startswith("/api/v1/")
    ws = req.path.startswith("/ws/")
    if not api and not ws:
        return await handler(req)
    token = principal.set(None)
    try:
        try:
            throttle(("edge", req.remote), 600, 10)
            if ws:
                throttle(("ws-open", req.remote), 60, 60)
        except Failure:
            return denied("RATE_LIMITED")
        if any(
            len(req.headers.getall(name, [])) > 1
            for name in ("Origin", "Authorization", "Idempotency-Key")
        ):
            return denied("INVALID_INPUT")
        if req.headers.get("Content-Encoding", "identity").lower() != "identity":
            return denied("INVALID_INPUT")
        if req.headers.get("Sec-Fetch-Site") == "cross-site":
            return denied("FORBIDDEN")
        return await handler(req)
    finally:
        principal.reset(token)


async def headers(req, resp):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Content-Security-Policy"] = (
        "frame-ancestors 'none'; object-src 'none'; base-uri 'self'"
    )
    if req.path.startswith(("/api/", "/ws/")):
        resp.headers["Cache-Control"] = "private, no-store"
        resp.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    if resp.status in (401, 403, 413, 415, 429):
        audit.warning(
            "request_denied status=%d operation=%s",
            resp.status,
            req.get("operation", "transport"),
        )
    elif resp.status < 300 and req.get("operation") in (
        1,
        2,
        4,
        5,
        6,
        62,
        63,
        "device",
    ):
        audit.info("request_accepted operation=%s", req["operation"])

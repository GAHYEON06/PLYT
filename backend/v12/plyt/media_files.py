"""Short-lived media grants and file access checks."""

from .access import blocked, member
from .common import at, secret
from .config import BASE
from .database import D
from .runtime import links
from .media_bridge import pipeline
from aiohttp import web
import asyncio, re, time


def grant(u, bucket, path, **scope):
    t = secret()
    if bucket == "hls" and not scope.get("edit"):
        scope["generation"] = D["lives"][scope["live"]].get("_generation")
    links[t] = (time.time() + 300, u, bucket, path, scope)
    return BASE + "/api/v1/files/" + t + "/" + path.name


def canclip(u, x):
    if x["_owner"] == u:
        return True
    if u and blocked(u, x["_owner"]):
        return False
    return x["visibility"] == "public" or (
        x.get("_roomShared") and member(u, x["_room"])
    )


async def files(req):
    t = req.match_info["token"]
    if t not in links:
        raise web.HTTPNotFound()
    exp, u, b, p, s = links[t]
    name = req.match_info["name"]
    if exp <= time.time():
        raise web.HTTPGone()
    if b == "clip":
        x = D["clips"].get(s["cid"])
        if (
            not x
            or not canclip(u, x)
            or (s.get("share") and s["share"] not in D["shares"])
        ):
            raise web.HTTPNotFound()
    else:
        if not member(u, s["room"]) or D["rooms"][s["room"]].get("liveId") != s["live"]:
            raise web.HTTPForbidden()
        if not s.get("edit"):
            live = D["lives"].get(s["live"], {})
            if live.get("state") != "live" or live.get("_generation") != s.get(
                "generation"
            ):
                raise web.HTTPGone()
        if s.get("edit") and D["edits"].get(s["edit"], {}).get("expiresAt", "") <= at():
            raise web.HTTPGone()
        if re.fullmatch(r"\d+\.ts", name):
            if not s.get("edit"):
                try:
                    rows = pipeline.read(p.parent / "segments.json")
                except (OSError, ValueError):
                    raise web.HTTPNotFound()
                if not any(row[0] == name for row in rows):
                    raise web.HTTPGone()
            p = p.parent / name
            # Close the segment before HTTPS delivery. Seeking can cancel an
            # in-flight Windows sendfile while the rolling buffer retires it.
            if "Range" not in req.headers:
                try:
                    payload = await asyncio.to_thread(p.read_bytes)
                except FileNotFoundError:
                    raise web.HTTPGone()
                return web.Response(
                    body=payload,
                    content_type="video/mp2t",
                    headers={"Cache-Control": "private, no-store"},
                )
        elif name == "index.m3u8" and not s.get("edit"):
            try:
                rows = pipeline.read(p.parent / "segments.json")
                return web.Response(
                    text=pipeline.manifest(rows, folder=p.parent),
                    content_type="application/vnd.apple.mpegurl",
                    headers={"Cache-Control": "private, no-store"},
                )
            except (OSError, ValueError, IndexError):
                raise web.HTTPNotFound()
    if name != p.name or not p.is_file():
        raise web.HTTPNotFound()
    return web.FileResponse(p, headers={"Cache-Control": "private, no-store"})

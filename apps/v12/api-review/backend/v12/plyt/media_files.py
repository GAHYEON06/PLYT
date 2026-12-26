"""Short-lived media grants and file access checks."""

from .access import blocked, member
from .common import at, secret
from .config import BASE
from .database import D
from .runtime import links
from .security import principal
from .media_bridge import pipeline
from aiohttp import web
import asyncio, re, time


def grant(u, bucket, path, **scope):
    t = secret()
    if u and principal.get():
        scope["session"] = principal.get()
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
    if "session" in s:
        owner = D["sessions"].get(s["session"], {})
        if owner.get("user") != u or owner.get("expiry", 0) <= time.time():
            raise web.HTTPGone()
    if b == "clip":
        if s.get("share"):
            share = D["shares"].get(s["share"], {})
            if share.get("clipId") != s["cid"] or share.get("expiresAt", "") <= at():
                raise web.HTTPNotFound()
        x = D["clips"].get(s["cid"])
        if (
            not x
            or not canclip(u, x)
            or (s.get("share") and x["visibility"] != "public")
        ):
            raise web.HTTPNotFound()
    else:
        if (
            not member(u, s["room"])
            or D["rooms"][s["room"]].get("liveId")
            != D["lives"].get(s["live"], {}).get("liveId")
            or D["lives"].get(s["live"], {}).get("state") == "ended"
        ):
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
    # Count the first successful MP4 transfer per short-lived playback grant.
    # Repeated seeks, partial requests and thumbnail requests must not inflate it.
    if b == "clip" and name == "clip.mp4" and req.method == "GET":
        return ClipResponse(p, s)
    return web.FileResponse(p, headers={"Cache-Control": "private, no-store"})


class ClipResponse(web.FileResponse):
    def __init__(self, path, scope):
        super().__init__(path, headers={"Cache-Control": "private, no-store"})
        self.scope = scope

    async def prepare(self, request):
        writer = await super().prepare(request)
        if self.status in (200, 206) and not self.scope.get("counted"):
            from .database import save
            current = D["clips"].get(self.scope["cid"])
            if current is not None:
                current["_views"] = current.get("_views", 0) + 1
                self.scope["counted"] = True
                save()
        return writer

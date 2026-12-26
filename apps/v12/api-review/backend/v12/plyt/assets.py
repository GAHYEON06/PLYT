"""Image upload, moderation status and default effects."""

from .common import Failure, check, permit, public, uid
from .config import BASE, ROOT
from .context import RequestContext
from .database import D, get
from aiohttp import web
from PIL import Image
import io, asyncio


def asset(u, i, usage):
    a = get("assets", i)
    permit(a["_owner"] == u and a["usage"] == usage)
    check(a["status"] == "approved", 409, "ASSET_PENDING")
    return a["url"]


def effects(u):
    return {
        k + "Url": D["effects"].get(u, {}).get(k, BASE + "/api/v1/images/" + k + ".png")
        for k in ["win", "lose", "cheer"]
    }


async def image(req):
    name = req.match_info["name"]
    if name in D["assets"] and D["assets"][name]["status"] == "approved":
        return web.FileResponse(ROOT / (name + ".png"))
    import struct, zlib

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))

    color = {"win": "22be84", "lose": "ef6461", "cheer": "7951e9"}.get(
        req.match_info["name"]
    )
    if not color:
        raise web.HTTPNotFound()
    raw = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", 32, 32, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress((b"\0" + bytes.fromhex(color) * 32) * 32))
        + chunk(b"IEND", b"")
    )
    return web.Response(body=raw, content_type="image/png")


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    body = ctx.body
    params = ctx.request.match_info
    if operation == 47:
        a = uid()
        raw = body["file"]
        check(0 < len(raw) <= 2097152, 413, "FILE_TOO_LARGE")
        check(
            raw.startswith((b"\x89PNG", b"\xff\xd8\xff"))
            or raw[:4] == b"RIFF"
            and raw[8:12] == b"WEBP",
            415,
            "INVALID_IMAGE",
        )
        await asyncio.to_thread(validate_image, raw)
        (ROOT / (a + ".pending")).write_bytes(raw)
        D["assets"][a] = dict(
            _owner=user_id, assetId=a, usage=body["usage"], status="pending"
        )
        return public(D["assets"][a])
    if operation == 48:
        a = get("assets", params["assetId"])
        permit(a["_owner"] == user_id)
        ident = a["assetId"]
        if (ROOT / (ident + ".png")).exists():
            a.update(status="approved", url=BASE + "/api/v1/images/" + ident + ".png")
        elif (ROOT / (ident + ".rejected")).exists():
            a["status"] = "rejected"
        return public(a)
    if operation == 88:
        slot = ctx.request.match_info["slot"]
        check(slot in ("cheer", "win", "lose"))
        values = dict(D["effects"].get(user_id, {}))
        if body.get("reset"):
            values.pop(slot, None)
        else:
            values[slot] = asset(user_id, body["assetId"], slot)
        D["effects"][user_id] = values
        return effects(user_id)
    if operation in (49, 50):
        if operation == 49:
            D["effects"][user_id] = {
                k: asset(user_id, body[k + "AssetId"], k)
                for k in ("cheer", "win", "lose")
                if body.get(k + "AssetId")
            }
        return effects(user_id)


def validate_image(raw):
    try:
        with Image.open(io.BytesIO(raw), formats=["PNG", "JPEG", "WEBP"]) as im:
            if (
                im.width * im.height > 16000000
                or max(im.size) > 8192
                or getattr(im, "is_animated", False)
            ):
                raise ValueError()
            im.load()
    except (
        OSError,
        ValueError,
        SyntaxError,
        Image.DecompressionBombError,
        OverflowError,
    ):
        raise Failure(415, "INVALID_IMAGE") from None

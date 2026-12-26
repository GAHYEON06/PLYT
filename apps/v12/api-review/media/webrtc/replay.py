"""Same-origin HLS and persistent clip API for the local gateway."""
import asyncio
import sys
import time
import uuid
from pathlib import Path

from aiohttp import web

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import pipeline as p


def uid(value):
    if not isinstance(value, str) or p.ident(value) != value:
        raise ValueError("invalid id")
    return value


def window(root):
    info = p.begin(root)
    rows = p.read(root / "edits" / info["editId"] / "edit.json")["segments"]
    return dict(info, originMs=rows[0][1],
                earliestMs=max(rows[0][1], info["anchorMs"] - p.WINDOW))


def library(root):
    clips = []
    for path in root.glob("*/clips/*/clip.json"):
        try:
            stream = uid(path.parents[2].name)
            clip = uid(path.parent.name)
            info = p.read(path)
            clips.append(dict(streamId=stream, clipId=clip, durationMs=info["durationMs"],
                              createdMs=path.stat().st_mtime_ns // 1000000))
        except (ValueError, KeyError, FileNotFoundError):
            continue
    return sorted(clips, key=lambda c: c["createdMs"], reverse=True)


def media(root, group, name):
    if group == "live":
        folder = root / group
        rows = p.read(folder / "segments.json")
    else:
        folder = root / "edits" / uid(group)
        info = p.read(folder / "edit.json")
        if info["expiresAt"] <= time.time():
            raise web.HTTPGone()
        rows = info["segments"]
    if name == "index.m3u8":
        return web.Response(body=p.read_published(folder / name),
                            content_type="application/vnd.apple.mpegurl")
    if name not in {row[0] for row in rows}:
        raise web.HTTPNotFound()
    return web.Response(body=p.read_published(folder / name), content_type="video/mp2t")


def install(app, rooms, prefix):
    async def status(req):
        return await rooms.get(req).status(req)

    async def player(req):
        name = req.match_info["asset"]
        path = HERE / "player.html" if not name else HERE.parents[1] / "build/player" / name
        return web.FileResponse(path)

    async def listing(req):
        gateway = rooms.get(req)
        if prefix:
            return web.json_response(await gateway.store.clips(gateway.id, req["user"]))
        return web.json_response(await asyncio.to_thread(library, gateway.root))

    async def handle(req):
        gateway = rooms.get(req)
        exporting = gateway.exporting
        m = req.match_info
        try:
            root = gateway.root / uid(m["stream"])
            if not root.is_dir():
                raise web.HTTPNotFound()
            if "clip" in m:
                cid = uid(m["clip"])
                if req.method == "POST":
                    rows = await gateway.store.sql("""UPDATE plyt_media.clips SET deleted_at=now()
                        WHERE id=%s AND broadcast_id=%s AND owner_id=%s AND deleted_at IS NULL
                        RETURNING id""", (cid, root.name, req["user"]))
                    if not rows:
                        raise web.HTTPForbidden()
                    return web.json_response({"ok":True})
                if not await gateway.store.sql("""SELECT id FROM plyt_media.clips
                        WHERE id=%s AND broadcast_id=%s AND deleted_at IS NULL""",(cid,root.name)):
                    raise web.HTTPNotFound()
                path = root / "clips" / cid / m["name"]
                if not path.is_file():
                    raise web.HTTPNotFound()
                return web.FileResponse(path)
            if "group" in m:
                return await asyncio.to_thread(media, root, m["group"], m["name"])
            if req.method == "GET":
                return web.json_response(await asyncio.to_thread(p.status, root))
            body = await req.json()
            if not isinstance(body, dict):
                raise ValueError()
            if m["action"] == "begin":
                if not gateway.recorder or gateway.recorder.root != root:
                    raise web.HTTPConflict(text="CHANGED")
                info = await asyncio.to_thread(window, root)
                await gateway.store.redis.set("plyt:edit:"+info["editId"], req["user"], ex=300)
                return web.json_response(info)
            edit = uid(body["editId"])
            if await gateway.store.redis.get("plyt:edit:"+edit) != req["user"].encode():
                raise web.HTTPForbidden()
            if m["action"] == "cancel":
                await asyncio.to_thread(p.cancel, root, edit)
                return web.json_response({"ok": True})
            start, end = body["startMs"], body["endMs"]
            if type(start) != int or type(end) != int or not 0 <= start < end or end-start > p.WINDOW:
                raise ValueError()
            if exporting.locked():
                raise web.HTTPConflict(text="BUSY")
            async with exporting:
                result = await asyncio.to_thread(p.extract, root, edit, uid(body["requestId"]), start, end)
            await req["access"].check(req)
            await gateway.store.save(root.name, result, req["user"])
            return web.json_response(result)
        except BlockingIOError:
            raise web.HTTPConflict(text="BUSY")
        except FileNotFoundError:
            raise web.HTTPNotFound(text="MISSING")
        except (ValueError, KeyError) as exc:
            if str(exc) == "Edit expired":
                raise web.HTTPGone()
            raise web.HTTPBadRequest(text="INVALID_REQUEST")

    routes = app.router
    routes.add_get(prefix + "/replay/status", status)
    routes.add_get(prefix + r"/replay/{asset:hls\.min\.js|LICENSE|}", player)
    routes.add_get(prefix + "/replay/clips", listing)
    base = prefix + "/replay/{stream}/"
    routes.add_get(base + "window", handle)
    routes.add_get(base + r"{group}/{name:index\.m3u8|[0-9]{8}\.ts}", handle)
    routes.add_get(base + r"clips/{clip}/{name:clip\.mp4|thumbnail\.jpg}", handle)
    routes.add_post(base + "clips/{clip}/delete", handle)
    routes.add_post(base + "{action:begin|cancel|save}", handle)

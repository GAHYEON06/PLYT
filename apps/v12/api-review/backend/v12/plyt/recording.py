"""Rolling replay and fixed edit snapshots."""

from .access import live
from .streams import target
from .common import Failure, at, check, conflict, public
from .config import ROOT
from .context import RequestContext
from .database import D
from .media_bridge import pipeline
from .jobs import storage_available
from .runtime import recorders
from .clip_effects import snapshot
import errno
from .media_files import grant


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    query = ctx.request.query
    live_id = ctx.request.match_info.get("liveId")
    lid = live_id
    live_id = target(user_id, lid, query.get("streamId"))
    x = live(user_id, live_id)
    room_id = x["roomId"]
    conflict(x["state"] != "ended")
    root = ROOT / live_id
    raw = query.get("offsetMs", "0")
    if operation == 52:
        check(raw.isascii() and raw.isdecimal() and len(raw) <= 9, 400, "INVALID_INPUT")
        check(int(raw) <= pipeline.WINDOW, 416, "OUT_OF_WINDOW")
    if x["state"] != "live":
        raise Failure(409, "REPLAY_NOT_READY")
    try:
        w = pipeline.status(root)
    except (ValueError, IndexError, OSError):
        raise Failure(409, "REPLAY_NOT_READY")
    if operation == 52:
        check(
            int(raw) <= w["latestMs"] - w["earliestMs"],
            416,
            "OUT_OF_WINDOW",
        )
        return dict(
            streamId=live_id,
            earliestMs=w["earliestMs"],
            latestMs=w["latestMs"],
            windowMs=pipeline.WINDOW,
            gaps=[dict(startMs=a, endMs=body) for a, body in w["gaps"]],
            playlistUrl=grant(
                user_id, "hls", root / "live/index.m3u8", room=room_id, live=live_id
            ),
            expiresAt=at(300),
        )
    storage_available()
    try:
        meta = pipeline.begin(root)
        snapshot(
            recorders.get(live_id), root / "edits" / meta["editId"], meta["anchorMs"]
        )
    except OSError as exc:
        if exc.errno == errno.ENOSPC:
            raise Failure(507, "STORAGE_FULL")
        raise Failure(409, "REPLAY_NOT_READY")
    e = meta["editId"]
    folder = root / "edits" / e
    origin = pipeline.read(folder / "edit.json")["segments"][0][1]
    obj = dict(
        editId=e,
        liveId=lid,
        streamId=live_id,
        originMs=origin,
        anchorMs=meta["anchorMs"],
        earliestMs=max(origin, meta["anchorMs"] - meta["windowMs"]),
        windowMs=meta["windowMs"],
        playlistUrl=grant(
            user_id, "hls", folder / "index.m3u8", room=room_id, live=live_id, edit=e
        ),
        expiresAt=at(300),
        _owner=user_id,
        _generation=x.get("_generation"),
    )
    D["edits"][e] = obj
    return public(obj)

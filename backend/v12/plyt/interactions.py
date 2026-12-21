"""Drawing permissions and stroke clearing."""

from .access import live
from .common import conflict, permit, check, at, subset
from .context import RequestContext
from .events import emit
from .runtime import strokes, throttle
import re, uuid, asyncio


def clear(l):
    strokes.pop(l, None)
    emit(l, "drawing.cleared", dict(liveId=l))


async def dispatch(ctx: RequestContext):
    user_id = ctx.user
    body = ctx.body
    live_id = ctx.request.match_info.get("liveId")
    x = live(user_id, live_id)
    host = x["publisher"]["userId"]
    conflict(x["state"] != "ended")
    permit(user_id == host)
    x["drawingEnabled"] = body["enabled"]
    emit(
        live_id,
        "drawing.settings",
        dict(liveId=live_id, enabled=body["enabled"], ttlSec=30),
    )
    if not body["enabled"]:
        clear(live_id)
    return dict(enabled=body["enabled"], ttlSec=30)


def drawing(user_id, topics, event_type, body):
    live_id = body["liveId"]
    x = live(user_id, live_id)
    permit(x["state"] == "live" and live_id in topics)
    if event_type == "drawing.clear":
        permit(user_id == x["publisher"]["userId"])
        clear(live_id)
    elif event_type == "drawing.remove":
        permit(strokes[live_id].get(body["strokeId"]) == user_id)
        del strokes[live_id][body["strokeId"]]
        emit(live_id, "drawing.removed", subset(body, "strokeId liveId"))
    else:
        permit(event_type == "drawing.stroke" and x["drawingEnabled"])
        throttle((live_id, user_id, "draw"), 5, 1)
        check(
            1 <= len(body["points"]) <= 1500
            and 1 <= body["width"] <= 25
            and re.fullmatch("#[0-9a-fA-F]{6}", body["color"])
        )
        check(
            all(
                0 <= params["x"] <= 1 and 0 <= params["y"] <= 1
                for params in body["points"]
            )
        )
        sid = str(uuid.UUID(body["strokeId"]))
        conflict(sid not in strokes[live_id])
        strokes[live_id][sid] = user_id
        asyncio.get_running_loop().call_later(30, strokes[live_id].pop, sid, None)
        emit(
            live_id,
            "drawing.created",
            dict(
                subset(body, "liveId strokeId points color width"),
                authorId=user_id,
                expiresAt=at(30),
            ),
        )

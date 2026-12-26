"""Drawing permissions and stroke clearing."""

from .streams import target
from .access import live
from .common import conflict, permit, check, at, subset
from .context import RequestContext
from .events import emit
from .runtime import strokes, throttle
import re, uuid, asyncio


def clear(l, s):
    strokes.pop(s, None)
    emit(l, "drawing.cleared", dict(liveId=l, streamId=s))


async def dispatch(ctx: RequestContext):
    user_id = ctx.user
    body = ctx.body
    live_id = ctx.request.match_info.get("liveId")
    stream_id = target(user_id, live_id, body.get("streamId"))
    x = live(user_id, stream_id)
    host = x["publisher"]["userId"]
    conflict(x["state"] != "ended")
    permit(user_id == host)
    x["drawingEnabled"] = body["enabled"]
    emit(
        live_id,
        "drawing.settings",
        dict(liveId=live_id, streamId=stream_id, enabled=body["enabled"], ttlSec=30),
    )
    if not body["enabled"]:
        clear(live_id, stream_id)
    return dict(enabled=body["enabled"], ttlSec=30)


def drawing(user_id, topics, event_type, body):
    live_id = body["liveId"]
    stream_id = target(user_id, live_id, body.get("streamId"))
    x = live(user_id, stream_id)
    permit(x["state"] == "live" and live_id in topics)
    if event_type == "drawing.clear":
        permit(user_id == x["publisher"]["userId"])
        clear(live_id, stream_id)
    elif event_type == "drawing.remove":
        permit(strokes[stream_id].get(body["strokeId"]) == user_id)
        del strokes[stream_id][body["strokeId"]]
        emit(
            live_id,
            "drawing.removed",
            dict(subset(body, "strokeId liveId"), streamId=stream_id),
        )
    else:
        permit(event_type == "drawing.stroke" and x["drawingEnabled"])
        throttle((live_id, user_id, "draw"), 5, 1)
        check(
            isinstance(body["points"], list)
            and 1 <= len(body["points"]) <= 1500
            and type(body["width"]) in (int, float)
            and 1 <= body["width"] <= 25
            and re.fullmatch("#[0-9a-fA-F]{6}", body["color"])
        )
        check(
            all(
                isinstance(params, dict)
                and set(params) == {"x", "y"}
                and all(
                    type(v) in (int, float) and 0 <= v <= 1 for v in params.values()
                )
                for params in body["points"]
            )
        )
        sid = str(uuid.UUID(body["strokeId"]))
        conflict(sid not in strokes[stream_id])
        strokes[stream_id][sid] = user_id
        asyncio.get_running_loop().call_later(30, strokes[stream_id].pop, sid, None)
        emit(
            live_id,
            "drawing.created",
            dict(
                subset(body, "liveId strokeId points color width"),
                streamId=stream_id,
                authorId=user_id,
                expiresAt=at(30),
            ),
        )

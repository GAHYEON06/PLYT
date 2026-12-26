"""Rate-limited cheers and matching chat entries."""

from .streams import target
from .access import live, person
from .assets import asset, effects
from .chat import message
from .common import conflict, subset, uid
from .context import RequestContext
from .database import D
from .events import emit
from .runtime import throttle


async def dispatch(ctx: RequestContext):
    user_id = ctx.user
    body = ctx.body
    live_id = ctx.request.match_info.get("liveId")
    sid = target(user_id, live_id, body.get("streamId"))
    x = live(user_id, sid)
    room_id = x["roomId"]
    conflict(x["state"] != "ended")
    throttle((user_id, live_id, "cheer"), 1, 5, "CHEER_LIMIT")
    result = dict(
        cheerId=uid(),
        assetUrl=(
            asset(user_id, body["assetId"], "cheer")
            if body.get("assetId")
            else effects(user_id)["cheerUrl"]
        ),
    )
    D["cheers"][result["cheerId"]] = dict(
        result,
        streamId=sid,
        userId=user_id,
        liveId=live_id,
        message=body.get("message"),
    )
    emit(
        live_id,
        "cheer.created",
        dict(
            liveId=live_id,
            streamId=sid,
            sender=person(user_id),
            **result,
            **subset(body, "message")
        ),
    )
    message(
        user_id,
        D["rooms"][room_id]["conversationId"],
        dict(text=body.get("message", "응원합니다!"), liveId=live_id),
        "cheer",
    )
    return result

"""Versioned mission decisions, results and reaction events."""

from .streams import target
from .access import live, person
from .assets import asset
from .chat import message
from .common import at, conflict, permit, text, uid
from .context import RequestContext
from .database import D, get
from .events import emit


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    body = ctx.body
    params = ctx.request.match_info
    page = ctx.page
    live_id = ctx.request.match_info.get("liveId")
    if operation in (44, 45):
        m = get("missions", params["missionId"])
        live_id = m["liveId"]
    live(user_id, live_id)
    missions = [a for a in D["missions"].values() if a["liveId"] == live_id]
    if operation == 42:
        return page(missions)
    sid = target(
        user_id,
        live_id,
        m.get("streamId", live_id) if operation in (44, 45) else body.get("streamId"),
    )
    x = live(user_id, sid)
    host = x["publisher"]["userId"]
    room_id = x["roomId"]
    conflict(x["state"] != "ended")
    missions = [a for a in missions if a.get("streamId", live_id) == sid]
    if operation == 43:
        permit(user_id != host)
        conflict(sum(a["state"] in ("pending", "accepted") for a in missions) < 3)
        for usage in ("win", "lose"):
            if body.get(usage + "AssetId"):
                asset(user_id, body[usage + "AssetId"], usage)
        m = dict(
            missionId=uid(),
            liveId=live_id,
            author=person(user_id),
            state="pending",
            version=1,
            **dict(body, streamId=sid)
        )
        m["text"] = text(body, "text", 100)
        D["missions"][m["missionId"]] = m
    if operation in (44, 45):
        permit(user_id == host)
        conflict(
            m["version"] == body["version"]
            and m["state"] == ("pending" if operation == 44 else "accepted")
        )
        m["version"] += 1
        m["state"] = (
            ("accepted" if body["decision"] == "accept" else "rejected")
            if operation == 44
            else body["result"]
        )
        if operation == 45:
            slot = "win" if body["result"] == "success" else "lose"
            custom = m.get(slot + "AssetId")
            url = (
                asset(m["author"]["userId"], custom, slot)
                if custom
                else D["effects"].get(m["author"]["userId"], {}).get(slot)
            )
            effect = dict(
                liveId=live_id,
                missionId=m["missionId"],
                streamId=sid,
                result=body["result"],
                effect="ink" if body["result"] == "failure" else "stone",
                expiresAt=at(3),
            )
            if url:
                effect.update(effect="custom", assetUrl=url)
            emit(live_id, "effect.play", effect)
            message(
                user_id,
                D["rooms"][room_id]["conversationId"],
                dict(text=m["text"] + " · " + m["state"], liveId=live_id),
                "result",
            )
    if operation in (43, 44, 45):
        emit(live_id, "mission.changed", m)
        return m

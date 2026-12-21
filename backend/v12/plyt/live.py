"""Broadcast creation and WebRTC signaling."""

from .access import live, person, room
from .common import ack, at, conflict, permit, public, uid
from .context import RequestContext
from .database import D
from .rtc import connect, disconnect, expire_live, finish, ice, viewers
from .runtime import pcs
import asyncio


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    key = ctx.session_key
    body = ctx.body
    params = ctx.request.match_info
    page = ctx.page
    room_id = ctx.request.match_info.get("roomId")
    live_id = ctx.request.match_info.get("liveId")
    if room_id:
        o = room(user_id, room_id)
        if operation == 34:
            conflict(not o.get("liveId"))
            live_id = uid()
            o["liveId"] = live_id
            x = dict(
                liveId=live_id,
                roomId=room_id,
                publisher=person(user_id),
                state="preparing",
                startedAt=at(),
                viewerCount=0,
                drawingEnabled=True,
            )
            D["lives"][live_id] = x
            asyncio.create_task(expire_live(live_id, "preparing", 60))
            return public(x)
    if operation == 40:
        cid = params["connectionId"]
        if cid in pcs:
            permit(pcs[cid]["u"] == user_id)
            await disconnect(cid)
        return ack
    if live_id:
        x = live(user_id, live_id)
        host = x["publisher"]["userId"]
        room_id = x["roomId"]
        if operation == 35:
            return public(x)
        conflict(x["state"] != "ended")
        if operation == 36:
            return dict(iceServers=ice(user_id), expiresAt=at(300))
        if operation in (37, 38):
            permit((user_id == host) == (operation == 37))
            return await connect(
                user_id,
                live_id,
                key,
                body["sdp"],
                operation == 37,
                60 if ctx.request.headers.get("X-PLYT-FPS") == "60" else 30,
            )
        if operation == 39:
            return page(person(a) for a in viewers(live_id))
        if operation == 41:
            permit(user_id == host)
            await finish(live_id)
            return dict(endedAt=at())

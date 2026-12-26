"""Broadcast creation and WebRTC signaling."""

from .access import live, room
from .mobile_usb import local
from .streams import active, register, session, snapshot, stream, target, audience
from .common import ack, at, conflict, permit, check
from .context import RequestContext
from .database import D
from .rtc import connect, disconnect, expire_live, finish, ice, broadcast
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
    if operation in (34, 86):
        if operation == 86:
            root = live(user_id, live_id)
            check(session(live_id) == live_id, 404, "NOT_FOUND")
            room_id = root["roomId"]
        o = room(user_id, room_id)
        if operation == 34:
            check(not o.get("liveId"), 409, "LIVE_EXISTS")
            from .common import uid

            live_id = uid()
        sid = register(live_id, o, user_id, body)
        asyncio.create_task(expire_live(sid, "preparing", 60))
        broadcast(sid, "stream.joined")
        return snapshot(live_id) if operation == 34 else stream(sid)
    if operation == 40:
        cid = params["connectionId"]
        if cid in pcs:
            permit(pcs[cid]["u"] == user_id)
            await disconnect(cid)
        return ack
    root = live(user_id, live_id)
    check(session(live_id) == live_id, 404, "NOT_FOUND")
    if operation == 35:
        return snapshot(live_id)
    if operation == 41 and not active(live_id):
        permit(root.get("_lastUser", root["publisher"]["userId"]) == user_id)
        return dict(endedAt=root.get("_endedAt", at()))
    conflict(active(live_id))
    if operation == 36:
        return dict(iceServers=ice(user_id), expiresAt=at(300))
    if operation == 39:
        from .access import person

        return page(person(a) for a in sorted(audience(live_id)))
    if operation == 41:
        check(len(active(live_id)) == 1, 409, "USE_STREAM_END")
    sid = target(user_id, live_id, params.get("streamId") or body.get("streamId"))
    owner = D["lives"][sid]["publisher"]["userId"] == user_id
    if operation in (37, 38):
        permit(owner == (operation == 37))
        answer = await connect(
            user_id,
            sid,
            key,
            body["sdp"],
            operation == 37,
            60 if ctx.request.headers.get("X-PLYT-FPS") == "60" else 30,
            usb=(local(ctx.request) or ctx.request.get("online",False)) and ctx.request.headers.get("X-PLYT-USB") == "1",
        )
        return dict(answer, streamId=sid)
    permit(owner)
    await finish(sid)
    if operation == 87:
        return dict(
            streamId=sid, liveEnded=not active(live_id), revision=root["_revision"]
        )
    return dict(endedAt=root["_endedAt"])

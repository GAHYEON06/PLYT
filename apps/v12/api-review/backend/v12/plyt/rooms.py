"""Persistent rooms, invitations, membership and recovery."""

from .access import blocked, member, person, room
from .assets import asset
from .common import (
    ack,
    at,
    check,
    conflict,
    digest,
    permit,
    public,
    secret,
    subset,
    text,
    uid,
)
from .config import BASE
from .context import RequestContext
from .database import D, get
from .streams import active, session
from .events import emit, online
from .notifications import notify
from .rtc import disconnect
from .runtime import pcs


def invite(u, o, v=None):
    permit(o["ownerId"] == u)
    i = uid()
    x = dict(invitationId=i, roomId=o["roomId"], expiresAt=at(600), status="pending")
    if v:
        person(v)
        permit(not blocked(u, v) and v not in o["_members"])
        x["recipientId"] = v
        for old in D["invites"].values():
            if (
                old["roomId"] == o["roomId"]
                and old.get("recipientId") == v
                and old["status"] == "pending"
                and old["expiresAt"] > at()
            ):
                return public(old)
        notify(v, "roomInvite", i, u)
    else:
        token = secret()
        x["_hash"] = digest(token)
    D["invites"][i] = x
    return public(x) if v else dict(public(x), url=BASE + "/#invite=" + token)


def join(u, x):
    o = get("rooms", x["roomId"])
    check("_deleted" not in o, 410, "INVITE_EXPIRED")
    if x.get("_used") == u and member(u, o["roomId"]):
        return public(o)
    check(x["expiresAt"] > at() and x["status"] == "pending", 410, "INVITE_EXPIRED")
    permit(not blocked(u, o["ownerId"]))
    check(len(o["_members"]) < 20 or u in o["_members"], 409, "ROOM_FULL")
    o["_members"].setdefault(u, at())
    x.update(status="accepted", _used=u)
    o["memberCount"] = len(o["_members"])
    emit(
        o["conversationId"],
        "room.member",
        dict(roomId=o["roomId"], userId=u, action="join"),
    )
    return public(o)


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    body = ctx.body
    params = ctx.request.match_info
    page = ctx.page
    room_id = ctx.request.match_info.get("roomId")
    target_id = ctx.request.match_info.get("userId")
    if operation == 14:
        room_id, conversation_id = uid(), uid()
        o = dict(
            roomId=room_id,
            conversationId=conversation_id,
            title=text(body, "title", 80),
            ownerId=user_id,
            memberCount=1,
            lastActivityAt=at(),
            _members={user_id: at()},
        )
        if body.get("imageId"):
            o["imageUrl"] = asset(user_id, body["imageId"], "room")
        candidates = body.get("inviteeIds", [])
        check(
            len(set(candidates)) == len(candidates) <= 19
            and all(
                a in D["users"] and a != user_id and not blocked(user_id, a)
                for a in candidates
            )
        )
        D["rooms"][room_id] = o
        D["conversations"][conversation_id] = dict(room=room_id)
        return dict(
            room=public(o), invitations=[invite(user_id, o, a) for a in candidates]
        )
    if operation in (25, 83):
        x = next(
            (
                x
                for x in D["invites"].values()
                if x.get("_hash") == digest(body["token"])
            ),
            None,
        )
        check(x, 410, "INVITE_EXPIRED")
        if operation == 83:
            o = get("rooms", x["roomId"])
            check(
                "_deleted" not in o
                and x["expiresAt"] > at()
                and x["status"] == "pending",
                410,
                "INVITE_EXPIRED",
            )
            permit(not blocked(user_id, o["ownerId"]))
            return dict(
                title=o["title"],
                memberCount=len(o["_members"]),
                expiresAt=x["expiresAt"],
            )
        return join(user_id, x)
    if operation in (26, 27):
        x = get("invites", params["invitationId"])
        if operation == 27:
            permit(room(user_id, x["roomId"])["ownerId"] == user_id)
            conflict(x["status"] == "pending")
            x["status"] = "revoked"
            return ack
        permit(x.get("recipientId") == user_id)
        if body["decision"] == "accept":
            return dict(status="accepted", room=join(user_id, x))
        conflict(x["status"] == "pending")
        x["status"] = "declined"
        return dict(status="declined")
    if operation == 21:
        o = get("rooms", room_id)
        permit(o["ownerId"] == user_id)
        check(o.get("restoreUntil", "") > at(), 410, "RESTORE_EXPIRED")
        del o["_deleted"], o["restoreUntil"]
        return public(o)
    if room_id:
        o = room(user_id, room_id)
        members = o["_members"]
        owner = o["ownerId"] == user_id
        if operation == 85:
            permit(owner)
            rows = [
                public(v)
                for v in D["invites"].values()
                if v["roomId"] == room_id
                and v.get("recipientId")
                and v["status"] == "pending"
                and v["expiresAt"] > at()
            ]
            result = page(sorted(rows, key=lambda v: v["expiresAt"], reverse=True))
            return {k: v for k, v in result.items() if v is not None}
        if operation == 15:
            return public(o)
        if operation == 22:
            return page(
                dict(
                    user=person(a),
                    role="owner" if a == o["ownerId"] else "member",
                    joinedAt=t,
                    online=online(a),
                )
                for a, t in members.items()
            )
        if operation != 18:
            permit(owner)
        if operation in (23, 24):
            return invite(user_id, o, body.get("recipientId"))
        if operation == 16:
            if "title" in body:
                o["title"] = text(body, "title", 80)
            if body.get("removeImage"):
                o.pop("imageUrl", None)
            if "imageId" in body:
                o["imageUrl"] = asset(user_id, body["imageId"], "room")
        if operation == 17:
            check(body["userId"] in members)
            o["ownerId"] = body["userId"]
            emit(
                o["conversationId"],
                "room.member",
                dict(roomId=room_id, userId=o["ownerId"], action="transfer"),
            )
        if operation in (18, 19, 28):
            target = target_id if operation == 28 else user_id
            if operation == 28:
                check(target in members and target != user_id)
            if o.get("liveId"):
                conflict(
                    operation != 19
                    and all(
                        D["lives"][s]["publisher"]["userId"] != target
                        for s in active(o["liveId"])
                    )
                )
            if operation == 19 or len(members) == 1:
                o.update(_deleted=at(), restoreUntil=at(604800))
                for a in members:
                    emit(a, "room.deleted", subset(o, "roomId restoreUntil"))
                for x in D["invites"].values():
                    if x["roomId"] == room_id:
                        x["status"] = "revoked"
                return (
                    dict(deleted=True, restoreUntil=o["restoreUntil"])
                    if operation == 18
                    else dict(
                        roomId=room_id,
                        deletedAt=o["_deleted"],
                        restoreUntil=o["restoreUntil"],
                    )
                )
            if owner and operation == 18:
                check(
                    body.get("successorId") in members
                    and body["successorId"] != user_id
                )
                o["ownerId"] = body["successorId"]
            emit(
                o["conversationId"],
                "room.member",
                dict(
                    roomId=room_id,
                    userId=target,
                    action="kick" if operation == 28 else "leave",
                ),
            )
            del members[target]
            o["memberCount"] = len(members)
            for cid, z in list(pcs.items()):
                if z["u"] == target and session(z["l"]) == o.get("liveId"):
                    await disconnect(cid)
            return (
                ack
                if operation == 28
                else dict(deleted=False, nextOwnerId=o["ownerId"])
            )
        return public(o)

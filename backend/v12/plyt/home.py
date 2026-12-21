"""Home, room and clip feeds, with visibility filtering before pagination."""

from .access import follows, member, mutual
from .common import at, public, subset
from .community import clip
from .context import RequestContext
from .database import D
from .media_files import canclip


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    query = ctx.request.query
    page = ctx.page
    target_id = ctx.request.match_info.get("userId")
    rooms = sorted(
        [public(x) for k, x in D["rooms"].items() if member(user_id, k)],
        key=lambda x: x["lastActivityAt"],
        reverse=True,
    )
    lives = [
        public(D["lives"][x["liveId"]])
        for x in rooms
        if x.get("liveId")
        and D["lives"][x["liveId"]]["state"] == "live"
        and mutual(user_id, D["lives"][x["liveId"]]["publisher"]["userId"])
    ]
    notes = D["notifications"].get(user_id, [])
    lives.sort(key=lambda x: x["startedAt"], reverse=True)
    if operation == 9:
        return page(lives)
    if operation == 10:
        return page(rooms)
    if operation == 20:
        return page(
            subset(x, "roomId title restoreUntil")
            for x in D["rooms"].values()
            if x.get("restoreUntil", "") > at() and x["ownerId"] == user_id
        )
    rows = [
        x
        for x in reversed(list(D["clips"].values()))
        if (
            x["_owner"] == user_id
            if operation == 58
            else x["visibility"] == "public" and canclip(user_id, x)
        )
    ]
    if operation in (8, 11):
        rows = [x for x in rows if follows(user_id, x["_owner"])]
    if operation == 79:
        rows = [x for x in rows if x["_owner"] == target_id]
    if query.get("sort") in ("popular", "likes"):
        rows.sort(key=lambda x: len(x["_likes"]), reverse=True)
    if operation == 8:
        return dict(
            liveFriends=lives[:5],
            recentRooms=rooms[:5],
            followingClips=[clip(user_id, x) for x in rows[:5]],
            unreadCount=sum("readAt" not in x for x in notes),
        )
    result = page(rows)
    result["items"] = [clip(user_id, x) for x in result["items"]]
    return result

"""Profiles, reciprocal friendships, blocks and friend links."""

from .access import blocked, edge, follows, member, mutual, person
from .common import at, check, digest, permit, public, secret
from .config import BASE
from .context import RequestContext
from .database import D, get
from .events import online
from .streams import snapshot
from .notifications import notify


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    body = ctx.body
    query = ctx.request.query
    page = ctx.page
    target_id = ctx.request.match_info.get("userId")
    if operation == 89:
        check(user_id != target_id)
        person(target_id)
        reports = D["users"][user_id].setdefault("_reports", {})
        reports[target_id] = dict(reason=body["reason"], detail=body["detail"], submittedAt=at())
        return dict(received=True)
    if operation == 72:
        check(not get("users", target_id).get("_closed"), 404, "NOT_FOUND")
    if operation in (72, 73, 78):
        person(target_id)
        if operation == 78:
            return dict(
                user=person(target_id),
                bio=D["users"][target_id]["bio"],
                totalViews=sum(
                    clip.get("_views", 0) for clip in D["clips"].values()
                    if clip["_owner"] == target_id and clip["visibility"] == "public"
                ),
                followerCount=sum(follows(a, target_id) for a in D["users"]),
                followingCount=sum(follows(target_id, a) for a in D["users"]),
                following=follows(user_id, target_id),
                mutual=mutual(user_id, target_id),
                blocked=blocked(user_id, target_id),
            )
        check(user_id != target_id)
        if operation == 73:
            if body["blocked"]:
                D["blocks"][edge(user_id, target_id)] = True
                for k in (edge(user_id, target_id), edge(target_id, user_id)):
                    D["follow"].pop(k, None)
            else:
                D["blocks"].pop(edge(user_id, target_id), None)
            return body
        permit(not blocked(user_id, target_id))
        if body["following"]:
            if not follows(user_id, target_id):
                notify(target_id, "follow", user_id, user_id)
            D["follow"][edge(user_id, target_id)] = True
        else:
            D["follow"].pop(edge(user_id, target_id), None)
        return dict(
            following=follows(user_id, target_id), mutual=mutual(user_id, target_id)
        )
    if operation == 74:
        check(query.get("direction") in ("followers", "following"))
        return page(
            person(a)
            for a in D["users"]
            if (
                follows(user_id, a)
                if query["direction"] == "following"
                else follows(a, user_id)
            )
        )
    if operation == 75:

        def friend(a):
            x = dict(user=person(a), online=online(a))
            for sid, z in D["lives"].items():
                if (
                    z["publisher"]["userId"] == a
                    and z["state"] == "live"
                    and member(user_id, z["roomId"])
                ):
                    x.update(live=snapshot(z["liveId"]), streamId=sid)
            return x

        return page(friend(a) for a in D["users"] if mutual(user_id, a))
    if operation == 76:
        t = secret()
        D["friendLinks"][digest(t)] = [user_id, at(604800), at()]
        return dict(url=BASE + "/#friend=" + t, expiresAt=at(604800))
    if operation == 77:
        target_id, end, *issued = get("friendLinks", digest(body["token"]))
        check(end > at() and user_id != target_id and not blocked(user_id, target_id))
        if (
            issued
            and D["users"][user_id].get("_joined", "") > issued[0]
            and not follows(user_id, target_id)
        ):
            D["follow"][edge(user_id, target_id)] = True
            notify(target_id, "follow", user_id, user_id)
        return dict(inviterId=target_id, following=follows(user_id, target_id))

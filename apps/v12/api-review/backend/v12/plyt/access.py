"""Membership, blocking and subscription checks shared by all transports."""

from .common import permit, subset
from .database import D, get


def person(u):
    return subset(get("users", u), "userId name avatarUrl")


def me(u):
    return dict(
        user=person(u),
        providers=(["email"] if "_hash" in D["users"][u] else [])
        + sorted(
            {
                key.split("/", 1)[0]
                for key, owner in D["identities"].items()
                if owner == u
            }
        ),
        **subset(D["users"][u], "bio email")
    )


def edge(a, b):
    return a + "/" + b


def blocked(a, b):
    return edge(a, b) in D["blocks"] or edge(b, a) in D["blocks"]


def follows(a, b):
    return edge(a, b) in D["follow"]


def mutual(a, b):
    return follows(a, b) and follows(b, a) and not blocked(a, b)


def member(u, r):
    return (
        r in D["rooms"]
        and "_deleted" not in D["rooms"][r]
        and u in D["rooms"][r]["_members"]
    )


def room(u, r):
    obj = get("rooms", r)
    permit(member(u, r))
    obj["memberCount"] = len(obj["_members"])
    return obj


def conversation(u, c, write=False):
    obj = get("conversations", c)
    if "room" in obj:
        room(u, obj["room"])
    else:
        permit(u in obj["users"])
        if write:
            permit(mutual(*obj["users"]))
    return obj


def live(u, l):
    obj = get("lives", l)
    room(u, obj["roomId"])
    return obj


def allowed(u, t, k):
    if t == "personal":
        return k == u
    if t == "conversation":
        return bool(conversation(u, k))
    if t == "live":
        return bool(live(u, k))
    return False

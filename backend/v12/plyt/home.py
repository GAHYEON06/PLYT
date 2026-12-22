"""Home, room and clip feeds, with visibility filtering before pagination."""

from .access import follows, member, mutual, person
from .common import at, public, subset, check
from .community import clip
from .context import RequestContext
from .database import D
from .media_files import canclip
from .streams import snapshot
import unicodedata
import os, json, time
from collections import deque, Counter
from urllib.parse import urlsplit

# Keep only public titles, never raw search text or private contact queries.
_hits = deque(maxlen=4096)


def trends(viewer):
    counts = Counter()
    seen = set()
    for timestamp, user, cid in reversed(_hits):
        if timestamp < time.monotonic() - 3600:
            break
        item = D["clips"].get(cid)
        if not item or item["visibility"] != "public" or not canclip(viewer, item):
            continue
        pair = (user, item["title"])
        if pair not in seen:
            counts[item["title"]] += 1
            seen.add(pair)
    return [name for name, count in counts.most_common(5) if count >= 2]


def support_links(lives):
    links = {}
    try:
        config = json.loads(os.getenv("PLYT_CREATOR_LINKS", "{}"))
    except ValueError:
        return links
    if isinstance(config, dict):
        for live in lives:
            for stream in live["streams"]:
                user = stream["publisher"]["userId"]
                url = config.get(user)
                if isinstance(url, str) and url.startswith("https://"):
                    try:
                        parsed = urlsplit(url)
                        if parsed.hostname and not parsed.username and not parsed.password:
                            links[user] = url
                    except ValueError:
                        continue
    return links

async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    query = ctx.request.query
    page = ctx.page
    target_id = ctx.request.match_info.get("userId")
    if operation == 84:
        kind = query.get("type")
        term = unicodedata.normalize("NFC", query.get("q", "").strip())
        check(kind in ("friends", "clips") and 1 <= len(term) <= 80)

        def matches(value):
            return term.casefold() in unicodedata.normalize("NFC", value).casefold()

        if kind == "friends":
            rows = [
                person(a)
                for a, x in D["users"].items()
                if mutual(user_id, a) and matches(x["name"])
            ]
            rows.sort(key=lambda a: (a["name"], a["userId"]))
        else:
            rows = [
                clip(user_id, x)
                for x in D["clips"].values()
                if x["visibility"] == "public"
                and canclip(user_id, x)
                and matches(x["title"])
            ]
            rows.sort(key=lambda a: a["clipId"])
            rows.sort(key=lambda a: a["createdAt"], reverse=True)
        if kind == "clips" and rows and "cursor" not in query:
            _hits.append((time.monotonic(), user_id, rows[0]["clipId"]))
        result = page(rows)
        return dict(type=kind, **{k: v for k, v in result.items() if v is not None})
    rooms = sorted(
        [public(x) for k, x in D["rooms"].items() if member(user_id, k)],
        key=lambda x: x["lastActivityAt"],
        reverse=True,
    )
    visible = [snapshot(x["liveId"]) for x in rooms if x.get("liveId")]
    lives = [
        item
        for item in visible
        if any(
            s["state"] == "live" and mutual(user_id, s["publisher"]["userId"])
            for s in item["streams"]
        )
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
            liveFriends=lives if query.get("layout") == "desktop" else lives[:5],
            trendingClips=trends(user_id),
            creatorLinks=support_links(visible),
            liveRooms={x["roomId"]: x["title"] for x in rooms if x.get("liveId")},
            recentRooms=[
                dict(
                    z,
                    unreadCount=sum(
                        m["seq"]
                        > D["conversations"][z["conversationId"]]
                        .get("reads", {})
                        .get(user_id, 0)
                        and m["author"]["userId"] != user_id
                        for m in D["conversations"][z["conversationId"]].get("msgs", [])
                    ),
                    lastMessage=next(
                        (
                            m.get("text") or "클립"
                            for m in reversed(
                                D["conversations"][z["conversationId"]].get("msgs", [])
                            )
                        ),
                        "",
                    ),
                )
                for z in (rooms if query.get("layout") == "desktop" else rooms[:5])
            ],
            followingClips=[clip(user_id, x) for x in rows[:5]],
            unreadCount=sum("readAt" not in x for x in notes),
        )
    result = page(rows)
    result["items"] = [clip(user_id, x) for x in result["items"]]
    return result

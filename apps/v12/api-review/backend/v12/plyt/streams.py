"""One persisted media record per stream. The first record anchors the session."""

from .access import live, person
from .common import at, check, public, text, uid
from .database import D
from .runtime import pcs


def session(sid):
    return D["lives"].get(sid, {}).get("_session", sid)


def active(lid):
    root = D["lives"][lid]
    return [s for s in root.get("_ids", [lid]) if D["lives"][s]["state"] != "ended"]


def target(user, lid, sid=None):
    live(user, lid)
    check(session(lid) == lid, 404, "NOT_FOUND")
    keys = active(lid)
    if sid is None:
        check(len(keys) == 1, 409, "STREAM_REQUIRED")
        sid = keys[0]
    check(sid in keys, 404, "STREAM_NOT_FOUND")
    return sid


def register(lid, room, user, body):
    first = lid not in D["lives"]
    if not first:
        check(active(lid) and room.get("liveId") == lid, 409, "LIVE_ENDED")
        check(
            all(D["lives"][s]["publisher"]["userId"] != user for s in active(lid)),
            409,
            "STREAM_EXISTS",
        )
    sid = lid if first else uid()
    row = dict(
        liveId=lid,
        roomId=room["roomId"],
        publisher=person(user),
        state="preparing",
        startedAt=at(),
        viewerCount=0,
        drawingEnabled=True,
        _session=lid,
        title=text(body, "title", 80) if "title" in body else room["title"],
        gameName=text(body, "gameName", 60) if "gameName" in body else "기타",
    )
    D["lives"][sid] = row
    if first:
        row["_ids"] = []
        room["liveId"] = lid
    D["lives"][lid].setdefault("_ids", [lid]).append(sid)
    return sid


def stream(sid):
    row = public(D["lives"][sid])
    row.pop("roomId")
    row.pop("viewerCount")
    row.setdefault("title", "라이브")
    row.setdefault("gameName", "기타")
    return dict(row, streamId=sid)


def audience(lid):
    return {p["u"] for p in pcs.values() if not p["pub"] and session(p["l"]) == lid}


def snapshot(lid):
    root = D["lives"][lid]
    rows = [stream(sid) for sid in active(lid)]
    main = dict(rows[0]) if rows else stream(root.get("_last", lid))
    main.pop("streamId")
    states = {r["state"] for r in rows}
    main.update(
        roomId=root["roomId"],
        startedAt=root["startedAt"],
        viewerCount=len(audience(lid)),
        revision=root.get("_revision", 0),
        streams=rows,
        state=next(
            (s for s in ("live", "reconnecting", "preparing") if s in states), "ended"
        ),
    )
    return main

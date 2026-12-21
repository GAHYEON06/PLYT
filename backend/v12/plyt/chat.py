"""DM and room message persistence shared by HTTP and realtime."""

from .access import conversation, live, mutual, person
from .common import at, check, permit, subset, text, uid
from .context import RequestContext
from .database import D
from .events import emit
from .runtime import throttle
import uuid


def message(u, c, b, kind="text"):
    conv = conversation(u, c, True)
    msgs = conv.setdefault("msgs", [])
    if kind == "text":
        b = dict(
            clientEventId=str(uuid.UUID(b["clientEventId"])),
            text=text(b, "text"),
            **subset(b, "liveId")
        )
        for m in msgs:
            if (
                m["author"]["userId"] == u
                and m.get("clientEventId") == b["clientEventId"]
            ):
                return m
        throttle((u, c), 10, 10)
        if "liveId" in b:
            permit(live(u, b["liveId"])["roomId"] == conv.get("room"))
    m = dict(
        messageId=uid(),
        conversationId=c,
        seq=len(msgs) + 1,
        author=person(u),
        kind=kind,
        createdAt=at(),
        **b
    )
    msgs.append(m)
    conv["last"] = at()
    if "room" in conv:
        D["rooms"][conv["room"]]["lastActivityAt"] = conv["last"]
    emit(c, "message.created", m)
    return m


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    body = ctx.body
    query = ctx.request.query
    page = ctx.page
    conversation_id = ctx.request.match_info.get("conversationId")

    def unread(x):
        return sum(
            m["seq"] > x.get("reads", {}).get(user_id, 0)
            and m["author"]["userId"] != user_id
            for m in x.get("msgs", [])
        )

    def dm(k, x):
        return dict(
            conversationId=k,
            peer=person(next(a for a in x["users"] if a != user_id)),
            unreadCount=unread(x),
            lastActivityAt=x["last"],
        )

    if operation == 29:
        return page(
            dm(k, x)
            for k, x in D["conversations"].items()
            if user_id in x.get("users", [])
        )
    if operation == 30:
        target_id = body["userId"]
        permit(mutual(user_id, target_id))
        pair = sorted([user_id, target_id])
        conversation_id = D["pairs"].setdefault("/".join(pair), uid())
        return dm(
            conversation_id,
            D["conversations"].setdefault(conversation_id, dict(users=pair, last=at())),
        )
    x = conversation(user_id, conversation_id)
    if operation == 31:
        msgs = x.get("msgs", [])
        if "afterSeq" in query:
            return page(m for m in msgs if m["seq"] > int(query["afterSeq"]))
        res = page(reversed(msgs))
        res["items"].reverse()
        return res
    if operation == 32:
        return message(user_id, conversation_id, body)
    reads = x.setdefault("reads", {})
    check(0 <= body["lastReadSeq"] <= len(x.get("msgs", [])))
    reads[user_id] = max(body["lastReadSeq"], reads.get(user_id, 0))
    emit(
        conversation_id,
        "conversation.read",
        dict(
            conversationId=conversation_id, userId=user_id, lastReadSeq=reads[user_id]
        ),
    )
    return dict(lastReadSeq=reads[user_id], unreadCount=unread(x))

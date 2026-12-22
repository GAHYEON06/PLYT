"""DM and room message persistence shared by HTTP and realtime."""

from .access import conversation, live, mutual, person
from .common import at, check, permit, subset, text, uid
from .context import RequestContext
from .database import D
from .events import emit
from .runtime import throttle
import uuid
import base64
from pathlib import Path
from .config import ROOT


def message(u, c, b, kind="text"):
    conv = conversation(u, c, True)
    msgs = conv.setdefault("msgs", [])
    if kind == "file":
        for old in msgs:
            if (
                old["author"]["userId"] == u
                and old.get("clientEventId") == b["clientEventId"]
            ):
                return old
        name = b["filename"]
        check(
            0 < len(name) <= 120
            and not any(ord(ch) < 32 or ch in "/\\:" for ch in name)
        )
        ext = Path(name).suffix.lower()
        check(
            ext
            in {
                ".png",
                ".jpg",
                ".jpeg",
                ".webp",
                ".mp4",
                ".webm",
                ".pdf",
                ".txt",
                ".csv",
                ".docx",
                ".pptx",
                ".xlsx",
            },
            415,
            "INVALID_FILE",
        )
        throttle(("attachment", u), 6, 60)
        data = b["attachment"]
        file_id = uid()
        folder = ROOT / "chat-files"
        folder.mkdir(exist_ok=True)
        (folder / file_id).write_bytes(data)
        b = dict(
            clientEventId=b["clientEventId"], text=name, fileId=file_id, size=len(data)
        )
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
        if "fileId" in query:
            file_id = str(uuid.UUID(query["fileId"]))
            check(any(m.get("fileId") == file_id for m in msgs), 404, "NOT_FOUND")
            path = ROOT / "chat-files" / file_id
            check(path.is_file(), 404, "NOT_FOUND")
            return dict(content=base64.b64encode(path.read_bytes()).decode("ascii"))
        if "search" in query:
            term = query["search"].strip().casefold()
            check(len(term) <= 100)
            msgs = [
                m
                for m in msgs
                if term in m.get("text", "").casefold()
                and (
                    not query.get("author") or m["author"]["userId"] == query["author"]
                )
                and (
                    query.get("files") != "1"
                    or m.get("fileId")
                    or m.get("clipId")
                    or "https://" in m.get("text", "")
                    or "http://" in m.get("text", "")
                )
            ]
        if "afterSeq" in query:
            return page(m for m in msgs if m["seq"] > int(query["afterSeq"]))
        res = page(reversed(msgs))
        res["items"].reverse()
        participants = (D["rooms"][x["room"]]["_members"] if "room" in x else x["users"])
        res["readers"] = [
            dict(userId=u, lastReadSeq=seq)
            for u, seq in x.get("reads", {}).items() if u in participants and u != user_id
        ]
        return res
    if operation == 32:
        return message(
            user_id, conversation_id, body, "file" if "attachment" in body else "text"
        )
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

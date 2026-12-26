"""Clip playback, publication, sharing, likes and comments."""

from .access import person, room
from .chat import message
from .common import Failure, ack, at, check, digest, permit, public, secret, text, uid
from .config import BASE
from .context import RequestContext
from .database import D, get
from .media_files import canclip, grant
from .notifications import notify
from .runtime import links
from pathlib import Path
import shutil


def clip(u, x, share=None):
    check(canclip(u, x), 404, "NOT_FOUND")
    return dict(
        public(x),
        author=person(x["_owner"]),
        thumbnailUrl=grant(
            u, "clip", Path(x["_path"]) / "thumbnail.jpg", cid=x["clipId"], share=share
        ),
        liked=u in x["_likes"],
        viewCount=x.get("_views", 0),
        likeCount=len(x["_likes"]),
        commentCount=len(x["_comments"]),
    )


def playback(u, x, share=None):
    return dict(
        clip=clip(u, x, share),
        playbackUrl=grant(
            u, "clip", Path(x["_path"]) / "clip.mp4", cid=x["clipId"], share=share
        ),
        expiresAt=at(300),
    )


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    body = ctx.body
    params = ctx.request.match_info
    page = ctx.page
    room_id = ctx.request.match_info.get("roomId")
    clip_id = ctx.request.match_info.get("clipId")
    if room_id:
        o = room(user_id, room_id)
        if operation == 61:
            x = get("clips", body["clipId"])
            permit(x["_owner"] == user_id and x["_room"] == room_id)
            x["_roomShared"] = True
            return message(user_id, o["conversationId"], body, "clip")
    if operation == 64:
        a = D["shares"].get(digest(body["token"]))
        check(
            a
            and a["expiresAt"] > at()
            and D["clips"].get(a["clipId"], {}).get("visibility") == "public",
            404,
            "SHARE_UNAVAILABLE",
        )
        return playback(user_id, D["clips"][a["clipId"]], digest(body["token"]))
    if operation == 71:
        k = params["commentId"]
        x = get("clips", get("comments", k))
        permit(x["_comments"][k]["author"]["userId"] == user_id)
        del x["_comments"][k], D["comments"][k]
        return ack
    if clip_id:
        x = get("clips", clip_id)
        check(canclip(user_id, x), 404, "NOT_FOUND")
        if operation == 67:
            return playback(user_id, x)
        if operation == 68:
            if body["liked"]:
                x["_likes"][user_id] = True
            else:
                x["_likes"].pop(user_id, None)
            return dict(liked=body["liked"], likeCount=len(x["_likes"]))
        if operation == 69:
            return page(x["_comments"].values())
        if operation == 70:
            k = uid()
            z = dict(
                commentId=k,
                text=text(body, "text"),
                createdAt=at(),
                author=person(user_id),
            )
            x["_comments"][k] = z
            D["comments"][k] = clip_id
            notify(x["_owner"], "comment", clip_id, user_id)
            return z
        permit(x["_owner"] == user_id)
        if operation in (59, 60, 63):
            if operation == 59:
                x.update(body)
                if body.get("visibility") == "private":
                    x.pop("_roomShared", None)
                    for token, entry in list(links.items()):
                        if entry[4].get("cid") == clip_id:
                            links.pop(token, None)
            if operation != 59 or x["visibility"] == "private":
                for token, a in list(D["shares"].items()):
                    if a["clipId"] == clip_id and (
                        operation != 63 or a["shareId"] == params["shareId"]
                    ):
                        del D["shares"][token]
            if operation == 60:
                for comment in x["_comments"]:
                    D["comments"].pop(comment, None)
                del D["clips"][clip_id]
                shutil.rmtree(x["_path"], ignore_errors=True)
            return clip(user_id, x) if operation == 59 else ack
        if operation == 62:
            permit(x["visibility"] == "public")
            token = secret()
            z = dict(shareId=uid(), expiresAt=at(604800))
            D["shares"][digest(token)] = dict(z, clipId=clip_id)
            return dict(z, url=BASE + "/#share=" + token)
    raise Failure(501, "NOT_IMPLEMENTED")

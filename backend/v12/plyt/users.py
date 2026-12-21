"""Current profile, nickname normalization and free entitlement."""

from .access import me
from .assets import asset
from .common import check
from .context import RequestContext
from .database import D
import unicodedata


def normalize(name, u=None):
    name = unicodedata.normalize("NFC", name.strip())
    check(2 <= len(name) <= 20)
    check(
        not any(x["name"] == name and k != u for k, x in D["users"].items()),
        409,
        "NAME_TAKEN",
    )
    return name


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    body = ctx.body
    if operation == 7:
        return me(user_id)
    if operation == 80:
        obj = D["users"][user_id]
        if "name" in body:
            obj["name"] = normalize(body["name"], user_id)
        if "bio" in body:
            obj["bio"] = body["bio"]
        if body.get("removeAvatar"):
            obj.pop("avatarUrl", None)
        if "avatarId" in body:
            obj["avatarUrl"] = asset(user_id, body["avatarId"], "avatar")
        return me(user_id)
    if operation == 65:
        return dict(plan="free", replayWindowMs=120000)

"""Notification delivery, listing and read receipts."""

from .access import person
from .common import at, check, uid
from .context import RequestContext
from .database import D
from .events import emit


def notify(u, kind, key, a):
    n = dict(
        notificationId=uid(), kind=kind, resourceId=key, actor=person(a), createdAt=at()
    )
    D["notifications"].setdefault(u, []).insert(0, n)
    emit(u, "notification.created", n)


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    user_id = ctx.user
    params = ctx.request.match_info
    page = ctx.page
    notes = D["notifications"].get(user_id, [])
    if operation == 12:
        return page(notes)
    if operation == 13:
        item = next(
            (x for x in notes if x["notificationId"] == params["notificationId"]), None
        )
        check(item, 404, "NOT_FOUND")
        return dict(readAt=item.setdefault("readAt", at()))

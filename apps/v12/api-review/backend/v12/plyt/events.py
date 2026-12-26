"""Event envelopes and authorized fan-out."""

from .access import allowed
from .desktop_bus import forward
from .common import Failure, at, uid
from .config import BASE, client_urls
from .runtime import sockets
from .security import active
import asyncio


def event(t, p):
    return dict(eventId=uid(), createdAt=at(), type=t, payload=p)


def emit(k, t, p):
    forward(k, t, p)
    for ws, (u, s, topics) in list(sockets.items()):
        try:
            if active(s) and k in topics and allowed(u, topics[k], k):
                origin = ws.get("origin", BASE)
                asyncio.create_task(
                    ws.send_json(
                        event(
                            t, client_urls(p, origin, origin) if origin != BASE else p
                        )
                    )
                )
        except Failure:
            topics.pop(k, None)


def online(u):
    return any(x[0] == u for x in sockets.values())

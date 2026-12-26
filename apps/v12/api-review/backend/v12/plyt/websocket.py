"""Single-use tickets, subscriptions and client event dispatch."""

from .access import allowed, mutual
from .chat import message
from .common import Failure, check, permit, uid
from .config import BASE
from .database import D, save
from .events import emit, event, online
from .interactions import drawing
from .runtime import lock, sockets, tickets, throttle
from .security import active, audit
from aiohttp import web
import asyncio, time, uuid, json


async def ws_handler(req):
    if req.headers.get("Origin", BASE) != req.get("plyt_origin", BASE):
        raise web.HTTPForbidden()
    ws = web.WebSocketResponse(heartbeat=25, max_msg_size=131072)
    ws["origin"] = req.get("plyt_origin", BASE)
    await ws.prepare(req)
    topics = {}
    try:
        first = await ws.receive_json(timeout=5)
        check(first["type"] == "session.auth")
        key, end = tickets.pop(first["payload"]["ticket"])
        check(end > time.time() and active(key))
        u = D["sessions"][key]["user"]
        check(sum(owner == u for owner, _, _ in sockets.values()) < 12)
        sockets[ws] = (u, key, topics)
        await ws.send_json(
            event("session.ready", dict(connectionId=uid(), heartbeatSec=25))
        )
        for a in D["users"]:
            if mutual(u, a):
                emit(a, "presence.changed", dict(userId=u, online=True))
        async for msg in ws:
            try:
                if not active(sockets[ws][1]):
                    await ws.close(code=4001)
                    break
                try:
                    throttle(("ws", u), 60, 1)
                except Failure:
                    audit.warning("websocket_rate_limit")
                    await ws.close(code=1008)
                    break
                check(msg.type == web.WSMsgType.TEXT)
                o = msg.json()
                json.dumps(o, ensure_ascii=False, allow_nan=False).encode("utf8")
                check(
                    isinstance(o, dict)
                    and isinstance(o.get("type"), str)
                    and isinstance(o.get("payload"), dict)
                    and isinstance(o.get("clientEventId"), str)
                )
                t, b, k = o["type"], o["payload"], str(uuid.UUID(o["clientEventId"]))
                async with lock:
                    permit(active(sockets[ws][1]))
                    if t in ("subscription.add", "subscription.remove"):
                        topic, res = b["topic"], b["resourceId"]
                        permit(allowed(u, topic, res))
                        if t == "subscription.add":
                            check(res in topics or len(topics) < 64)
                            topics[res] = topic
                            await ws.send_json(event("subscription.ready", b))
                            continue
                        topics.pop(res, None)
                    elif t == "message.send":
                        message(u, b["conversationId"], dict(b, clientEventId=k))
                        save()
                    elif t.startswith("drawing."):
                        drawing(u, topics, t, b)
                    else:
                        raise Failure(400, "INVALID_INPUT")
                await ws.send_json(event("ack", dict(clientEventId=k)))
            except (
                Failure,
                ValueError,
                KeyError,
                TypeError,
                AttributeError,
                RecursionError,
            ) as ex:
                code = ex.args[1] if isinstance(ex, Failure) else "INVALID_INPUT"
                await ws.send_json(event("error", dict(code=code, message=code)))
    except (
        Failure,
        KeyError,
        TypeError,
        ValueError,
        RecursionError,
        asyncio.TimeoutError,
    ):
        await ws.close(code=4001)
    finally:
        if sockets.pop(ws, None) and not online(u):
            for a in D["users"]:
                if mutual(u, a):
                    emit(a, "presence.changed", dict(userId=u, online=False))
    return ws

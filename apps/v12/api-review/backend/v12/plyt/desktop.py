"""Windows companion pairing and per-publisher control channel."""

import asyncio, secrets, time, uuid
from aiohttp import web
from .auth import session, revoke
from .common import check, permit, digest, uid, Failure
from .config import BASE
from .database import D, save
from .runtime import lock, throttle
from .security import active as valid
from .desktop_bus import codes, channels, Channel, active


def authenticated(req):
    auth = req.headers.get("Authorization", "")
    check(auth.startswith("Bearer "), 401, "UNAUTHORIZED")
    key = digest(auth[7:])
    s = D["sessions"].get(key, {})
    check(valid(key), 401, "UNAUTHORIZED")
    return key, s


def local(req):
    return (
        req.remote in ("127.0.0.1", "::1")
        and "plyt_origin" not in req
        and req.headers.get("Origin") == BASE
    )


async def control(req):
    try:
        throttle(("desktop-control", req.remote), 120, 10)
        permit(req.headers.get("Origin") == req.get("plyt_origin", BASE))
        check(0 < (req.content_length or 0) <= 1024)
        body = await req.json()
        check(isinstance(body, dict))
        action = req.match_info["action"]
        if action in ("claim", "register", "stop", "revoke", "code"):
            req["operation"] = "device"
        async with lock:
            now = time.time()
            for k, (end, _) in list(codes.items()):
                if end <= now:
                    codes.pop(k, None)
            if action in ("claim", "register"):
                permit(local(req))
                device = str(uuid.UUID(str(body.get("deviceId"))))
                if action == "claim":
                    throttle(("desktop.claim", req.remote), 10, 60)
                    code = digest(str(body.get("code", "")).strip().upper())
                    end, source = codes.pop(code, (0, None))
                    parent = D["sessions"].get(source, {})
                    check(end > now and valid(source), 400, "PAIR_INVALID")
                    cookies = []
                    data = session(parent["user"], cookies)
                    key = digest(data["accessToken"])
                    s = D["sessions"][key]
                    data["refreshToken"] = cookies[0]
                else:
                    key, s = authenticated(req)
                    permit(not s.get("_desktop"))
                    data = {}
                handle = uid()
                s.update(_desktop=handle, _device=device)
                data.update(handle=handle)
                save()
            else:
                key, s = authenticated(req)
                permit(not s.get("_desktop"))
                u = s["user"]
                if action == "code":
                    permit(local(req))
                    throttle(("desktop.code", u), 6, 60)
                    for k, (_, owner) in list(codes.items()):
                        if owner == key:
                            codes.pop(k, None)
                    code = secrets.token_hex(5).upper()
                    codes[digest(code)] = (now + 120, key)
                    data = dict(code=code, expiresIn=120)
                elif action == "list":
                    items = []
                    for other in D["sessions"].values():
                        if (
                            other["user"] != u
                            or not other.get("_desktop")
                            or other["expiry"] <= now
                        ):
                            continue
                        h = other["_desktop"]
                        ch = channels.get(h)
                        items.append(
                            dict(
                                handle=h,
                                device=other["_device"][:8],
                                online=bool(ch),
                                **(
                                    ch.status()
                                    if ch
                                    else dict(enabled=False, liveId=None)
                                )
                            )
                        )
                    data = dict(
                        items=items,
                        codePending=any(owner == key for _, owner in codes.values()),
                    )
                elif action in ("stop", "revoke"):
                    h = body.get("handle")
                    check(isinstance(h, str) and h)
                    target = next(
                        (
                            k
                            for k, v in D["sessions"].items()
                            if v["user"] == u and v.get("_desktop") == h
                        ),
                        None,
                    )
                    check(target, 404, "NOT_FOUND")
                    if action == "stop":
                        if h in channels:
                            channels[h].disable()
                    else:
                        await revoke(target)
                        save()
                    data = dict(done=True)
                else:
                    raise Failure(404, "NOT_FOUND")
        return web.json_response(
            dict(ok=True, data=data), headers={"Cache-Control": "no-store"}
        )
    except (Failure, TypeError, ValueError) as exc:
        n, code = exc.args if isinstance(exc, Failure) else (400, "INVALID_INPUT")
        return web.json_response(dict(ok=False, error=dict(code=code)), status=n)


async def events(req):
    if not local(req):
        raise web.HTTPForbidden()
    try:
        key, s = authenticated(req)
        handle = s["_desktop"]
    except (Failure, KeyError):
        raise web.HTTPUnauthorized()
    ws = web.WebSocketResponse(heartbeat=10, max_msg_size=2048)
    await ws.prepare(req)
    if not valid(key) or handle in channels:
        await ws.close(code=4001)
        return ws
    ch = channels[handle] = Channel(ws, handle, s["user"])
    ch.key = key
    sender = asyncio.create_task(ch.send())
    sender.add_done_callback(
        lambda task: asyncio.create_task(ws.close()) if not ws.closed else None
    )
    try:
        ch.disable()
        async for message in ws:
            throttle(("device-ws", handle), 30, 1)
            check(message.type == web.WSMsgType.TEXT)
            obj = message.json()
            check(isinstance(obj, dict))
            async with lock:
                permit(channels.get(handle) is ch and valid(ch.key))
                if obj["type"] == "bind":
                    ch.reset()
                    ch.live, ch.cid = obj["liveId"], obj["connectionId"]
                    permit(active(ch))
                elif obj["type"] == "allow":
                    permit(active(ch) and obj["version"] == ch.version)
                    ch.enabled = True
                elif obj["type"] == "stop":
                    ch.reset()
                else:
                    raise ValueError()
                ch.queue.put_nowait(ch.status())
    except (
        Failure,
        ValueError,
        KeyError,
        TypeError,
        RecursionError,
        asyncio.QueueFull,
    ):
        await ws.close(code=4003)
    finally:
        if channels.get(handle) is ch:
            channels.pop(handle)
        ch.reset()
        sender.cancel()
        await asyncio.gather(sender, return_exceptions=True)
    return ws


async def shutdown(app):
    for ch in list(channels.values()):
        ch.reset()
        await ch.ws.close(code=1001)

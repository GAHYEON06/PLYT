"""Isolated local application, real HTTP/WS clients and synthetic publisher records."""

import asyncio, tempfile, os, sys, uuid, time
from pathlib import Path
from aiohttp.test_utils import TestServer
from unittest.mock import AsyncMock


async def until(fn):
    for i in range(160):
        if fn():
            return
        await asyncio.sleep(0.05)
    raise AssertionError("condition timed out")


async def fails(action, code):
    try:
        await action
    except RuntimeError as exc:
        assert str(exc) == code, exc
    else:
        raise AssertionError("expected " + code)


async def main():
    import ctypes
    from native.hotkey import PanicKey, WM_HOTKEY, ID

    hot = PanicKey()
    try:
        if hot.available:
            assert ctypes.windll.user32.PostThreadMessageW(
                hot.thread_id, WM_HOTKEY, ID, 0
            )
            assert hot.pressed.wait(1)
            print("PASS Ctrl+Alt+F8 registration and internal WM_HOTKEY dispatch")
        else:
            print("Global shortcut unavailable")
    finally:
        hot.close()
    import server
    from plyt.desktop_bus import channels, forward, codes
    from plyt.runtime import pcs
    from plyt.common import digest, uid
    from plyt.database import D
    from plyt.config import BASE

    sys.path.insert(0, str(server.HERE / "native"))
    from publish import Client
    from bridge import Bridge, request

    async with TestServer(server.create()) as ts:
        web, other, app, extra = [Client(ts.port) for _ in range(4)]
        try:
            for i, c in enumerate([web, other]):
                await c.call(
                    1,
                    dict(
                        email=f"desktop{i}@example.org",
                        name=f"tester{i}",
                        password="test-device-123",
                    ),
                )
            owner = (await web.call(7))["user"]["userId"]
            room = (await web.call(14, dict(title="desk")))["room"]["roomId"]
            live = (await web.call(34, roomId=room))["liveId"]
            actions = []
            bridge = Bridge(app, actions.append)
            code = (await request(web, "code"))["code"]
            codes[digest(code)] = (0, "old")
            await fails(bridge.connect(code), "PAIR_INVALID")
            code = (await request(web, "code"))["code"]
            await web.call(5)
            await bridge.connect(code)
            await fails(Bridge(extra, actions.append).connect(code), "PAIR_INVALID")
            await fails(app.call(14, dict(title="forbidden")), "FORBIDDEN")
            await until(lambda: bridge.online)
            h = (await request(web, "list"))["items"][0]["handle"]
            assert not (await request(other, "list"))["items"]
            await fails(request(other, "stop", handle=h), "NOT_FOUND")
            print(
                "PASS expired and reused codes, session rotation, limited permissions, account isolation"
            )
            cid = uid()
            pcs[cid] = dict(
                pc=AsyncMock(), l=live, u=owner, pub=True, session=digest(app.token)
            )
            server.D["lives"][live]["state"] = "live"
            app.binding = (live, cid)
            await until(lambda: bridge.ready)

            def send(n):
                forward(live, "cheer.created", dict(liveId=live, cheerId=str(n)))

            send("off")
            bridge.enable()
            await until(lambda: bridge.enabled)
            await app.call(5)
            wrong = uid()
            forward(wrong, "cheer.created", dict(liveId=wrong, cheerId="wrong"))
            forward(live, "effect.play", dict(liveId=live, effect="unknown"))
            ident = uid()
            D["assets"][ident] = dict(status="approved")
            forward(
                live,
                "cheer.created",
                dict(
                    liveId=live,
                    cheerId="1",
                    assetUrl=BASE + "/api/v1/images/" + ident + ".png",
                ),
            )
            send(1)
            forward(
                live,
                "effect.play",
                dict(liveId=live, effect="ink", missionId=uid(), result="failure"),
            )
            forward(
                live,
                "effect.play",
                dict(liveId=live, effect="stone", missionId=uid(), result="success"),
            )
            forward(
                live,
                "drawing.created",
                dict(
                    liveId=live,
                    strokeId=uid(),
                    points=[dict(x=0.1, y=0.4)],
                    color="#123abc",
                    width=4,
                ),
            )
            await until(lambda: len(actions) >= 4)
            assert [m["kind"] for m in actions] == [
                "cheer",
                "ink",
                "stone",
                "stroke",
            ], actions
            assert actions[0]["assetId"] == ident
            del D["assets"][ident]
            for n in range(2, 24):
                send(n)
            await until(lambda: len(actions) == 8)
            assert channels[h].dropped == 19, channels[h].dropped
            print(
                "PASS source binding, cross-room isolation, effect allowlist, duplicate rejection and 8/s cap"
            )
            forward(live, "drawing.cleared", dict(liveId=live))
            await until(lambda: actions[-1]["kind"] == "clear")
            await request(web, "stop", handle=h)
            await until(lambda: not bridge.enabled)
            send("blocked")
            bridge.enable()
            await until(lambda: bridge.enabled)
            old = channels[h]
            await old.ws.close(code=1001)
            await until(lambda: channels.get(h) not in (old, None) and bridge.ready)
            assert not bridge.enabled and not channels[h].enabled
            send("disabled")
            assert len(actions) == 9
            print("PASS emergency stop, auto reconnect with consent reset")
            await request(web, "revoke", handle=h)
            await until(lambda: bridge.revoked)
            assert cid not in pcs and not (await request(web, "list"))["items"]
            await fails(app.call(7), "UNAUTHORIZED")
            print("PASS remote revoke and publisher disconnect")
        finally:
            for client in [app, web, other, extra]:
                await client.close()
    server.db.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as root:
        os.environ.update(PLYT_DATA=root, PLYT_ORIGIN="http://localhost:5218")
        asyncio.run(main())

"""Integration test using two real gateways and one private Redis socket."""
import asyncio
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile

import websockets


def port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def stop(proc):
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


async def recv(ws):
    return json.loads(await asyncio.wait_for(ws.recv(), 3))


async def send(ws, **event):
    await ws.send(json.dumps(event, ensure_ascii=False))


async def test(root):
    rooms = {room: secrets.token_hex(24) for room in ("alpha", "beta")}
    password = secrets.token_hex(24)
    sock = str(root / "redis.sock")
    config = root / "redis.conf"
    config.write_text(f'port 0\nunixsocket {sock}\nunixsocketperm 700\nsave ""\n'
                      f'appendonly no\ndir {root}\nrequirepass {password}\n')
    procs, clients = [], []

    def start(*args, **settings):
        p = subprocess.Popen(args, env=dict(os.environ, **settings),
                             stdout=subprocess.DEVNULL)
        procs.append(p)
        return p

    async def connect(index):
        for _ in range(60):
            try:
                ws = await websockets.connect(urls[index], close_timeout=1)
                clients.append(ws)
                return ws
            except OSError:
                await asyncio.sleep(.1)
        raise RuntimeError("Gateway unavailable")

    async def join(ws, room):
        for _ in range(50):
            await send(ws, type="join", room=room, token=rooms[room])
            result = await recv(ws)
            if result["type"] == "joined":
                return result["connectionId"]
            assert result["code"] == "REDIS_UNAVAILABLE", result
            await asyncio.sleep(.1)
        raise RuntimeError("Subscription unavailable")

    try:
        redis = start("redis-server", str(config))
        urls = []
        for _ in range(2):
            p = port()
            urls.append(f"ws://127.0.0.1:{p}/ws")
            start("./build/plyt-ws", PLYT_WS_ROOMS=json.dumps(rooms),
                  PLYT_WS_PORT=str(p), PLYT_REDIS_SOCKET=sock, PLYT_REDIS_PASSWORD=password)
        a, b, c = await connect(0), await connect(1), await connect(1)
        await send(a, type="chat", text="blocked")
        assert (await recv(a))["code"] == "JOIN_REQUIRED"
        await send(a, type="join", room="alpha", token="wrong")
        assert (await recv(a))["code"] == "FORBIDDEN"
        sender = await join(a, "alpha")
        await join(b, "alpha")
        await join(c, "beta")
        await asyncio.wait_for(await a.ping(), 2)
        await a.send("{")
        assert (await recv(a))["code"] == "INVALID_EVENT"
        await send(a, type="chat", room="beta", sender="fake", text="친구들 안녕!")
        msg = await recv(b)
        assert msg == await recv(a)
        assert msg["room"] == "alpha" and msg["sender"] == sender and msg["text"] == "친구들 안녕!"
        await send(c, type="chat", text="other")
        assert (await recv(c))["text"] == "other"
        await b.close()
        b = await connect(1)
        await join(b, "alpha")
        await send(b, type="chat", text="rejoined")
        assert (await recv(a))["text"] == "rejoined"
        assert (await recv(b))["text"] == "rejoined"
        stop(redis)
        await send(a, type="chat", text="offline")
        assert (await recv(a))["code"] == "REDIS_UNAVAILABLE"
        start("redis-server", str(config))
        for i in (0, 1):
            check = await connect(i)
            await join(check, "alpha")
            await check.close()
        for _ in range(3):
            await send(a, type="chat", text="restored")
            result = await recv(a)
            if result["type"] == "chat":
                break
            assert result["code"] == "REDIS_UNAVAILABLE"
        assert (await recv(b))["text"] == "restored"
        pending = await connect(0)
        await asyncio.wait_for(pending.wait_closed(), 14)
        await send(a, type="chat", text="still connected")
        assert (await recv(b))["text"] == "still connected"
        print("PASS: WebSocket auth, ping, isolation, cross-node delivery, rejoin and Redis recovery")
    finally:
        for ws in clients:
            await ws.close()
        for p in reversed(procs):
            stop(p)


with tempfile.TemporaryDirectory() as directory:
    asyncio.run(asyncio.wait_for(test(Path(directory)), 35))

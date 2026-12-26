"""Local sender control plane. No remote input, code execution or asset fetching."""

import asyncio, os, time, uuid
from pathlib import Path
from collections import deque
import aiohttp
from media import now


def installation():
    folder = Path(
        os.environ.get("PLYT_DATA", Path(os.environ["LOCALAPPDATA"]) / "PLYT" / "v12")
    )
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "sender.id"
    if not path.exists():
        path.write_text(str(uuid.uuid4()), "ascii")
    return str(uuid.UUID(path.read_text("ascii")))


async def request(client, action, **data):
    async with client.http.post(
        client.base + "/desktop/" + action,
        json=data,
        headers={"Authorization": "Bearer " + client.token, "Origin": client.origin},
        allow_redirects=False,
    ) as res:
        result = await res.json()
        if not result["ok"]:
            raise RuntimeError(result["error"]["code"])
        return result["data"]


class Bridge:
    def __init__(self, client, receive):
        self.closing=False
        self.client = client
        self.receive = receive
        self.ws = self.task = None
        self.revoked = self.enabled = self.ready = self.online = False
        self.seen = deque(maxlen=256)
        self.version = 0
        self.allowed = False
        self.received = 0
        self.device = installation()
        self.commands = asyncio.Queue(maxsize=2)

    async def connect(self, code=""):
        c = self.client
        data = await request(
            c, "claim" if code else "register", code=code, deviceId=self.device
        )
        if code:
            c.token = data["accessToken"]
            c.refresh = data["refreshToken"]
            c.until = now() + data["expiresIn"] - 60
        c.bridge = self
        self.task = asyncio.create_task(self.run())

    def stop(self):
        self.enabled = self.allowed = False
        while not self.commands.empty():
            self.commands.get_nowait()
        if self.online:
            self.commands.put_nowait(dict(type="stop"))

    def enable(self):
        if self.ready and not self.allowed and self.commands.empty():
            self.allowed = True
            self.commands.put_nowait(dict(type="allow", version=self.version))

    def accept(self, msg):
        if msg["type"] == "status":
            self.version = msg["version"]
            self.ready = bool(
                self.client.binding and self.client.binding[0] == msg["liveId"]
            )
            self.enabled = self.ready and self.allowed and msg["enabled"]
            if not msg["enabled"]:
                self.allowed = False
            return
        if msg["type"] != "effect" or not self.enabled or not self.client.binding:
            return
        if msg["liveId"] != self.client.binding[0] or msg["version"] != self.version:
            return
        if msg["eventId"] in self.seen or msg["expires"] <= time.time():
            return
        if msg["payload"]["kind"] not in (
            "ink",
            "stone",
            "custom",
            "cheer",
            "stroke",
            "remove",
            "clear",
        ):
            return
        self.seen.append(msg["eventId"])
        self.received += 1
        self.receive(msg["payload"])

    async def run(self):
        c = self.client
        delay = 1
        while not self.revoked and not self.closing:
            try:
                await c.renew()
                async with c.http.ws_connect(
                    c.base.split("/api/")[0] + "/ws/v1/desktop",
                    headers={"Authorization": "Bearer " + c.token},
                    origin=c.origin,
                    heartbeat=10,
                ) as ws:
                    self.ws = ws
                    self.online = True
                    delay = 1
                    bound = None
                    while not ws.closed and not self.closing:
                        if c.binding and c.binding != bound:
                            self.enabled = self.allowed = False
                            while not self.commands.empty():
                                self.commands.get_nowait()
                            bound = c.binding
                            self.ready = False
                            await ws.send_json(
                                dict(
                                    type="bind", liveId=bound[0], connectionId=bound[1]
                                )
                            )
                        if not c.binding:
                            bound = None
                        if not self.commands.empty():
                            await ws.send_json(self.commands.get_nowait())
                        await c.renew()
                        try:
                            msg = await ws.receive(timeout=0.15)
                        except asyncio.TimeoutError:
                            continue
                        if msg.type != aiohttp.WSMsgType.TEXT:
                            break
                        self.accept(msg.json())
                    self.revoked = ws.close_code == 4001
            except aiohttp.WSServerHandshakeError as e:
                self.revoked = e.status in (401, 403)
            except RuntimeError as e:
                self.revoked = str(e) in ("UNAUTHORIZED", "SESSION_EXPIRED")
            except (
                aiohttp.ClientError,
                OSError,
                asyncio.TimeoutError,
                ValueError,
                KeyError,
                TypeError,
            ):
                pass
            finally:
                self.online = self.ready = False
                self.ws = None
                self.stop()
            if not self.revoked and not self.closing:
                await asyncio.sleep(delay)
                delay = min(10, delay * 2)

    async def close(self):
        self.closing=True
        self.stop()
        if self.task:
            # Allow receive() to finish and close the websocket before cancellation.
            _,pending=await asyncio.wait([self.task],timeout=1)
            if pending:self.task.cancel()
            await asyncio.gather(self.task, return_exceptions=True)

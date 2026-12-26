"""Ephemeral sender channels. Only validated server events can enter the queue."""

import asyncio, time, re
from .config import BASE
from collections import deque
from .common import uid
from .database import D
from .runtime import pcs, recorders
from .clip_effects import remember

channels = {}
codes = {}


def active(channel):
    peer = pcs.get(channel.cid, {})
    live = D["lives"].get(channel.live, {})
    room = D["rooms"].get(live.get("roomId"), {})
    current = D["sessions"].get(peer.get("session"), {})
    return bool(
        peer.get("pub")
        and peer.get("l") == channel.live
        and peer.get("u") == channel.user
        and current.get("_desktop") == channel.handle
        and min(current.get("expiry", 0), current.get("until", 0)) > time.time()
        and live.get("state") == "live"
        and live["publisher"]["userId"] == channel.user
        and channel.user in room.get("_members", {})
        and room.get("liveId") == live.get("_session", channel.live)
    )


class Channel:
    def __init__(self, ws, handle, user):
        self.ws, self.handle, self.user = ws, handle, user
        self.live = self.cid = None
        self.enabled = False
        self.queue = asyncio.Queue(maxsize=12)
        self.times = deque()
        self.recent = deque(maxlen=256)
        self.delivered = self.dropped = 0
        self.version = 0

    def reset(self):
        self.enabled = False
        self.version += 1
        while not self.queue.empty():
            self.queue.get_nowait()

    def status(self):
        return dict(
            type="status",
            liveId=self.live if active(self) else None,
            enabled=self.enabled and active(self),
            version=self.version,
            delivered=self.delivered,
            dropped=self.dropped,
        )

    async def send(self):
        while True:
            msg = await self.queue.get()
            if msg["type"] == "effect":
                if (
                    not self.enabled
                    or not active(self)
                    or msg["version"] != self.version
                    or msg["expires"] <= time.time()
                ):
                    continue
                self.delivered += 1
            await asyncio.wait_for(self.ws.send_json(msg), 4)

    def disable(self):
        self.reset()
        self.queue.put_nowait(self.status())


def disconnect_channel(key):
    handle = D["sessions"].get(key, {}).get("_desktop")
    channel = channels.pop(handle, None)
    if channel:
        channel.reset()
        asyncio.create_task(channel.ws.close(code=4001))
    for code, (_, owner) in list(codes.items()):
        if owner == key:
            codes.pop(code, None)


def detach(cid):
    for ch in channels.values():
        if ch.cid == cid:
            ch.cid = ch.live = None
            ch.disable()


def forward(live_id, kind, p):
    if kind not in (
        "cheer.created",
        "effect.play",
        "drawing.created",
        "drawing.removed",
        "drawing.cleared",
    ):
        return
    if p.get("liveId") != live_id:
        return
    if kind == "cheer.created":
        key = "cheer:" + p["cheerId"]
        effect = dict(kind="cheer")
    elif kind == "effect.play":
        if p.get("effect") not in ("ink", "stone", "custom"):
            return
        key = "mission:" + p["missionId"]
        effect = dict(kind=p["effect"], result=p["result"])
    elif kind == "drawing.created":
        key = "draw:" + p["strokeId"]
        effect = dict(
            kind="stroke",
            strokeId=p["strokeId"],
            color=p["color"],
            width=p["width"],
            points=[[pt["x"], pt["y"]] for pt in p["points"]],
        )
    elif kind == "drawing.removed":
        key = "remove:" + p["strokeId"]
        effect = dict(kind="remove", strokeId=p["strokeId"])
    else:
        key = uid()
        effect = dict(kind="clear")
    if effect["kind"] in ("custom", "cheer"):
        url = p.get("assetUrl")
        if isinstance(url, str):
            match = re.fullmatch(
                re.escape(BASE + "/api/v1/images/") + r"([a-f0-9-]{36})\.png", url
            )
            if match and D["assets"].get(match[1], {}).get("status") == "approved":
                effect["assetId"] = match[1]
    live_id = p.get("streamId", live_id)
    remember(recorders.get(live_id), effect)
    for ch in channels.values():
        if ch.live != live_id or not ch.enabled or not active(ch):
            continue
        now = time.monotonic()
        while ch.times and ch.times[0] <= now - 1:
            ch.times.popleft()
        cleanup = effect["kind"] in ("remove", "clear")
        if cleanup and ch.queue.full():
            ch.disable()
            continue
        if key in ch.recent or (not cleanup and len(ch.times) >= 8) or ch.queue.full():
            ch.dropped += 1
            continue
        if not cleanup:
            ch.times.append(now)
        ch.recent.append(key)
        ch.queue.put_nowait(
            dict(
                type="effect",
                eventId=key,
                liveId=live_id,
                version=ch.version,
                expires=time.time() + 3,
                payload=effect,
            )
        )

"""Connection lifetime, relay, recorder and broadcast state transitions."""

from .desktop_bus import detach
from . import mobile_usb
from .common import Failure, check, conflict, public, subset, uid
from .config import ROOT
from .database import D, save
from .events import emit
from .streams import session, active, stream, snapshot, audience
from .media_bridge import Recorder
from .notifications import notify
from .runtime import lock, pcs, recorders, streams
from aiortc import (
    RTCIceServer,
    RTCConfiguration,
    RTCPeerConnection,
    RTCSessionDescription,
)
from aiortc.contrib.media import MediaRelay
from aiortc import MediaStreamTrack
import asyncio, base64, hmac, logging, os, shutil, time


class ViewerVideo(MediaStreamTrack):
    """Scale once per broadcast when multiple viewers need the same frame."""

    kind = "video"

    def __init__(self, live_id, source):
        super().__init__()
        self.live_id = live_id
        self.source = source
        self.last = None

    async def recv(self):
        while True:
            frame = await self.source.recv()
            count = len(viewers(self.live_id))
            if count < 2:
                self.last = None
                return frame
            cap = 24 if count >= 3 else 30
            if (
                frame.time is not None
                and self.last is not None
                and 0 <= frame.time - self.last < 0.94 / cap
            ):
                continue
            self.last = frame.time
            height = 540 if count >= 3 else 720
            ratio = min(1, height / frame.height, (height * 16 / 9) / frame.width)
            if ratio == 1:
                return frame
            return await asyncio.to_thread(
                frame.reformat,
                width=max(2, int(frame.width * ratio / 2) * 2),
                height=max(2, int(frame.height * ratio / 2) * 2),
                format="yuv420p",
            )

    def stop(self):
        super().stop()
        self.source.stop()


def ice(u):
    urls = os.environ.get("PLYT_TURN_URLS", "")
    shared = os.environ.get("PLYT_TURN_SECRET", "")
    stun = [v.strip() for v in os.getenv("PLYT_STUN_URLS", "").split(",") if v.strip()]
    servers = [dict(urls=stun)] if stun else []
    if not urls or not shared:
        return servers
    username = str(int(time.time() + 300)) + ":" + u
    credential = base64.b64encode(
        hmac.digest(shared.encode(), username.encode(), "sha1")
    ).decode()
    return servers + [
        dict(
            urls=[v.strip() for v in urls.split(",")],
            username=username,
            credential=credential,
        )
    ]


def viewers(l):
    return {x["u"] for x in pcs.values() if x["l"] == l and not x["pub"]}


def broadcast(l, change=None):
    lid = session(l)
    root = D["lives"][lid]
    room = D["rooms"][root["roomId"]]
    if change:
        root["_revision"] = root.get("_revision", 0) + 1
        payload = dict(liveId=lid, revision=root["_revision"])
        if change == "stream.left":
            payload["streamId"] = l
        else:
            payload["stream"] = stream(l)
        emit(room["conversationId"], change, payload)
    x = snapshot(lid)
    root["viewerCount"] = x["viewerCount"]
    for u in room["_members"]:
        emit(u, "live.changed", x)
    emit(room["conversationId"], "live.changed", x)
    emit(lid, "live.viewers", subset(x, "liveId viewerCount"))


async def expire_live(l, state, delay, generation=None):
    await asyncio.sleep(delay)
    async with lock:
        current = D["lives"].get(l)
        if (
            current
            and current["state"] == state
            and current.get("_generation") == generation
        ):
            await finish(l)
            save()


async def disconnect(cid):
    p = pcs.pop(cid, None)
    if not p:
        return
    if p.get("usb"):
        p["usb"].close()
    detach(cid)
    l = p["l"]
    await p["pc"].close()
    if p["pub"]:
        streams.pop(l, None)
        rec = recorders.pop(l, None)
        if D["lives"][l]["state"] != "ended":
            D["lives"][l]["state"] = "reconnecting"
            generation = D["lives"][l]["_generation"] = uid()
            broadcast(l, "stream.updated")
            for other, viewer in list(pcs.items()):
                if viewer["l"] == l and not viewer["pub"]:
                    await disconnect(other)
        if rec:
            try:
                await rec.stop()
            except Exception:
                logging.exception("Recorder shutdown failed for %s", l)
        if D["lives"][l]["state"] == "reconnecting":
            asyncio.create_task(expire_live(l, "reconnecting", 30, generation))
    if D["lives"][l]["state"] != "ended":
        broadcast(l)


async def finish(l):
    x = D["lives"][l]
    if x["state"] == "ended":
        return
    lid = session(l)
    x["state"] = "ended"
    root = D["lives"][lid]
    if not active(lid):
        from .common import at

        root.update(_last=l, _lastUser=x["publisher"]["userId"], _endedAt=at())
        r = D["rooms"][x["roomId"]]
        if r.get("liveId") == lid:
            r.pop("liveId", None)
    for cid, p in list(pcs.items()):
        if p["l"] == l:
            await disconnect(cid)
    for m in D["missions"].values():
        if m.get("streamId", m["liveId"]) == l and m["state"] in (
            "pending",
            "accepted",
        ):
            m["state"] = "expired"
            m["version"] += 1
            emit(lid, "mission.changed", m)
    shutil.rmtree(ROOT / l / "live", ignore_errors=True)
    for e, y in D["edits"].items():
        if y.get("streamId", y["liveId"]) == l and not y.get("_job"):
            shutil.rmtree(ROOT / l / "edits" / e, ignore_errors=True)
    broadcast(l, "stream.left")


async def connect(u, l, key, sdp, pub, fps=30, usb=False):
    x = D["lives"][l]
    if pub:
        conflict(l not in streams)
        # Wait for Windows to release FFmpeg and HTTP file handles before
        # registering a replacement publisher. A failed retry leaves no peer.
        folder = ROOT / l / "live"
        for attempt in range(21):
            if not folder.exists():
                break
            try:
                await asyncio.to_thread(shutil.rmtree, folder)
                break
            except FileNotFoundError:
                if not folder.exists():
                    break
            except PermissionError:
                if attempt == 20:
                    raise Failure(409, "STATE_CONFLICT")
            await asyncio.sleep(0.1)
        conflict(not folder.exists())
    else:
        conflict(l in streams)
        check(
            (u in audience(session(l)) or len(audience(session(l))) < 4)
            and len(viewers(l)) < 4,
            429,
            "VIEWER_LIMIT",
        )
    cid = uid()
    pc = RTCPeerConnection(
        RTCConfiguration(iceServers=[RTCIceServer(**item) for item in ice(u)])
    )

    @pc.on("connectionstatechange")
    async def changed():
        if pc.connectionState in ("failed", "closed") and cid in pcs:
            async with lock:
                await disconnect(cid)
                save()

    bridge = mobile_usb.UsbPeer() if usb else None
    if usb:
        sdp = mobile_usb.offer(sdp)
    try:
        await pc.setRemoteDescription(RTCSessionDescription(sdp=sdp, type="offer"))
        if pub:
            tracks = [r.track for r in pc.getReceivers() if r.track]
            check(sum(t.kind == "video" for t in tracks) == 1)
            check(sum(t.kind == "audio" for t in tracks) <= 1)
            relay = MediaRelay()
        else:
            relay, tracks = streams[l]
            for t in tracks:
                if any(a.kind == t.kind for a in pc.getTransceivers()):
                    pc.addTrack(relay.subscribe(t, buffered=False))
        await pc.setLocalDescription(await pc.createAnswer())
        if bridge:
            await bridge.attach(pc)
    except Exception:
        if bridge:
            bridge.close()
        await pc.close()
        raise Failure(400, "INVALID_SDP")
    pcs[cid] = dict(usb=bridge, pc=pc, l=l, u=u, pub=pub, session=key)
    if pub:
        streams[l] = (
            relay,
            [
                (
                    ViewerVideo(l, relay.subscribe(t, buffered=False))
                    if t.kind == "video"
                    else t
                )
                for t in tracks
            ],
        )
        recorders[l] = Recorder(
            ROOT / l, [relay.subscribe(t, buffered=False) for t in tracks], fps=fps
        )
        resumed = x["state"] == "reconnecting"
        x["_generation"] = (
            uid()
        )  # Reused segment names belong to this publisher connection.
        x["state"] = "live"
        root = D["lives"][session(l)]
        for a in D["rooms"][x["roomId"]]["_members"]:
            if a != u and not resumed and not root.get("_notified"):
                notify(a, "liveStarted", session(l), u)
        root["_notified"] = True
    broadcast(l, "stream.updated" if pub else None)
    answer = pc.localDescription.sdp
    if bridge:
        import re
        answer = re.sub(r"(?m)^a=candidate:.*?\r?$", "a=candidate:1 1 udp 2130706431 127.0.0.1 9 typ host\r", answer)
        answer = re.sub(r"(?m)^c=IN IP[46] .*?\r?$", "c=IN IP4 0.0.0.0\r", answer)
    return dict(connectionId=cid, type="answer", sdp=answer)

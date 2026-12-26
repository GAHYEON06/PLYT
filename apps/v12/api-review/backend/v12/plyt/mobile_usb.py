"""Local Android USB transport for one authenticated, bundled WebRTC peer."""
import asyncio
import re
from aiohttp import web, WSMsgType
from aiortc import RTCIceCandidate
from .runtime import pcs
from .common import digest
from .config import BASE
from .security import active

def local(req):
    return (req.remote in ("127.0.0.1", "::1") and "plyt_origin" not in req
            and req.headers.get("Origin") == BASE)

def offer(sdp):
    return "".join(line for line in sdp.splitlines(True)
                   if not line.startswith(("a=candidate:", "a=end-of-candidates")))

class UsbPeer(asyncio.DatagramProtocol):
    def __init__(self):
        self.out = asyncio.Queue(128)
        self.transport = None
        self.ws = None

    def datagram_received(self, data, addr):
        if not self.out.full() and len(data) <= 4096:
            self.out.put_nowait(data)

    async def attach(self, pc):
        # Only the server's own bound ICE host socket is reachable.
        candidate = next(c for c in pc.getTransceivers()[0].receiver.transport
                         .transport.iceGatherer.getLocalCandidates()
                         if c.type == "host" and c.protocol == "udp" and ":" not in c.ip)
        self.transport, _ = await asyncio.get_running_loop().create_datagram_endpoint(
            lambda: self, local_addr=(candidate.ip, 0), remote_addr=(candidate.ip, candidate.port))
        ip, port = self.transport.get_extra_info("sockname")
        await pc.addIceCandidate(RTCIceCandidate(component=1, foundation="1", ip=ip,
            port=port, priority=2130706431, protocol="udp", type="host", sdpMLineIndex=0))
        await pc.addIceCandidate(None)

    def close(self):
        if self.transport:
            self.transport.close()
        if self.ws:
            asyncio.create_task(self.ws.close())

async def media(req):
    item = pcs.get(req.match_info["cid"], {})
    relay = item.get("usb")
    key = digest(req.headers.get("Authorization", "").removeprefix("Bearer "))
    if (not (local(req) or req.get("online",False)) or not relay or relay.ws is not None or
            item["session"] != key or not active(key)):
        raise web.HTTPForbidden()
    ws = web.WebSocketResponse(max_msg_size=4096, heartbeat=20, compress=False)
    relay.ws = ws
    await ws.prepare(req)
    async def send():
        while not ws.closed:
            await ws.send_bytes(await relay.out.get())
    task = asyncio.create_task(send())
    try:
        async for msg in ws:
            if msg.type != WSMsgType.BINARY or not active(item["session"]):
                break
            relay.transport.sendto(msg.data)
    finally:
        task.cancel()
        await ws.close()
    return ws

async def oauth_callback(req):
    """Return the provider code to the initiating Android app via the USB loopback."""
    import html
    import time
    from urllib.parse import urlencode
    import oauth_flow
    provider = req.match_info["provider"]
    state = req.query.get("state", "")
    code = req.query.get("code", "")
    flow = oauth_flow.pending.get(state)
    if (req.remote not in ("127.0.0.1", "::1") or req.host != "localhost:5218"
            or not flow or flow[0] != provider or flow[3] <= time.time()
            or not 0 < len(code) <= 4096):
        raise web.HTTPBadRequest(text="Login cancelled or expired.")
    query = urlencode(dict(state=state, code=code))
    link = "intent://oauth/" + provider + "?" + query + "#Intent;scheme=plyt-mobile;package=com.plyt.mobile;end"
    return web.Response(content_type="text/html", headers={"Cache-Control":"no-store"},
        text='<meta name="viewport" content="width=device-width"><h2>PLYT</h2><a href="' +
        html.escape(link, quote=True) + '">앱으로 돌아가 로그인 완료</a>')

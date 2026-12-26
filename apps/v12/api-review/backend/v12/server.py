"""Public application factory and Windows worker compatibility exports."""

import os
from functools import partial

from aiohttp import web
from aiortc import RTCPeerConnection, RTCConfiguration, RTCSessionDescription
import oauth_flow
from plyt.config import HERE, ROOT, BASE, routes, spec
from plyt.common import uid
from plyt.database import db, D
from plyt.runtime import sockets
from plyt.media_bridge import pipeline
from plyt.jobs import encode
from plyt.lifecycle import lifecycle
from plyt.http_api import api
from plyt.assets import image
from plyt.media_files import files
from plyt.websocket import ws_handler
from plyt import desktop, security, mobile_usb


def create(dist=None):
    app = web.Application(client_max_size=2200000)
    app.middlewares.append(security.guard)
    app.on_response_prepare.append(security.headers)
    app.cleanup_ctx.append(lifecycle)
    app.on_shutdown.append(desktop.shutdown)
    for i, (method, path, _, _) in routes.items():
        app.router.add_route(method, "/api/v1" + path, partial(api, i=int(i)))
    app.router.add_get("/ws/v1", ws_handler)
    app.router.add_get("/ws/v1/mobile/{cid}", mobile_usb.media)
    app.router.add_post("/api/v1/desktop/{action}", desktop.control)
    app.router.add_get("/ws/v1/desktop", desktop.events)
    app.router.add_get("/api/v1/images/{name}.png", image)
    app.router.add_get("/api/v1/files/{token}/{name}", files)
    # Optional built UI. Only the public bundle is served, never the source or data directory.
    dist = dist or HERE / "dist"
    if (dist / "index.html").is_file():

        async def index(req):
            if req.path == "/":
                raise web.HTTPFound("/v1")
            return web.FileResponse(dist / "index.html")

        app.router.add_static("/assets/", dist / "assets", show_index=False)
        for path in ["/", "/v1", "/auth/callback/{provider}"]:
            app.router.add_get(path, index)
    else:
        app.router.add_get("/auth/callback/{provider}", mobile_usb.oauth_callback)
    return app


if __name__ == "__main__":
    web.run_app(
        create(),
        host="127.0.0.1",
        port=int(os.getenv("PLYT_PORT", "18120")),
        access_log=None,
    )

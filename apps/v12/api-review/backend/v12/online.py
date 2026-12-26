"""Explicit PLYT-only public routes. No development server or proxy forwarding."""
from pathlib import Path
import re, json, ipaddress
from functools import partial
from aiohttp import web
from windows_runtime import FRONT
from plyt import security, mobile_usb
from plyt.config import routes, HERE
from plyt.http_api import api
from plyt.websocket import ws_handler
from plyt.assets import image
from plyt.media_files import files

HOST_FILE=HERE/"online.host"
APK=HERE/"PLYT.apk"
def domain():
    try:
        value=HOST_FILE.read_text("ascii").strip()
    except OSError:
        return ""
    return value if re.fullmatch(r"[a-z0-9-]+\.(?:ngrok-free\.(?:app|dev)|ngrok\.(?:app|dev|io))",value) else ""

@web.middleware
async def boundary(req,handler):
    host=domain()
    if not host or req.remote!="127.0.0.1" or req.host!=host:
        raise web.HTTPNotFound()
    origin="https://"+host
    if req.headers.get("Origin",origin)!=origin or ((req.method not in ("GET","HEAD") or req.path.startswith("/ws/")) and req.headers.get("Origin")!=origin):
        raise web.HTTPForbidden()
    if req.path.startswith("/ws/") and req.headers.get("Upgrade","").lower()!="websocket":
        raise web.HTTPBadRequest()
    try:
        ip=str(ipaddress.ip_address(req.headers.get("X-Forwarded-For","127.0.0.1").split(",")[-1].strip()))
    except ValueError:
        raise web.HTTPBadRequest()
    r=req.clone(remote=ip,scheme="https")
    r["plyt_origin"]=origin
    r["online"]=True
    if req.method=="POST" and req.path.endswith(("/publish","/view")) and req.headers.get("X-PLYT-USB")!="1":
        return web.json_response({"ok":False,"error":{"code":"ANDROID_APP_REQUIRED"}},status=409)
    return await handler(r)

async def portal(req):
    return web.FileResponse(HERE/"online.html",headers={"Cache-Control":"no-store"})
async def download(req):
    if not APK.is_file():
        raise web.HTTPNotFound()
    return web.FileResponse(APK,headers={"Content-Type":"application/vnd.android.package-archive","Content-Disposition":'attachment; filename="PLYT.apk"',"Cache-Control":"no-cache"})
async def association(req):
    fp="9a01100af6366a8b12080b49b74c124341a11b82c1bde3e0619882a24a54e38f"
    return web.json_response([{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"com.plyt.mobile","sha256_cert_fingerprints":[":".join(re.findall("..",fp.upper()))]}}])
async def ready(req):
    return web.json_response({"service":"PLYT","ok":True})
async def index(req):
    return web.FileResponse(FRONT/"dist-online/index.html")
async def resource(req,path):
    return web.FileResponse(path)
def create():
    app=web.Application(client_max_size=2200000,middlewares=[boundary,security.guard])
    app.on_response_prepare.append(security.headers)
    for path in ("/","/join","/app"):
        app.router.add_get(path,portal)
    app.router.add_get("/v1",index)
    for asset in (FRONT/"dist-online/assets").iterdir():
        if asset.is_file() and not asset.is_symlink() and re.fullmatch(r"[a-zA-Z0-9_-]+\.(js|css|woff2|png|svg)",asset.name):
            app.router.add_get("/assets/"+asset.name,partial(resource,path=asset))
    app.router.add_get("/PLYT.apk",download)
    app.router.add_get("/.well-known/assetlinks.json",association)
    app.router.add_get("/online",ready)
    for i,(method,path,_,_) in routes.items():
        if int(i) not in (3,4):
            app.router.add_route(method,"/api/v1"+path,partial(api,i=int(i)))
    app.router.add_get("/ws/v1",ws_handler)
    app.router.add_get("/ws/v1/mobile/{cid}",mobile_usb.media)
    app.router.add_get("/api/v1/images/{name}",image)
    app.router.add_get("/api/v1/files/{token}/{name}",files)
    return app


"""Transport validation, idempotency and response envelopes."""

from .common import Failure, check, digest, permit, uid
from .config import BASE, routes, spec, client_urls
from .context import RequestContext
from .database import D, save
from .registry import HANDLERS
from .auth import prepare_exchange
from .runtime import lock
from aiohttp import web
import hashlib, json, time, uuid


def validate(b, s):
    check(isinstance(b, dict) and all(k in b for k in s.get("required", [])))
    for k, v in b.items():
        a = s.get("properties", {}).get(k)
        check(a)
        check(
            type(v)
            == dict(string=str, boolean=bool, integer=int, array=list).get(a["type"])
        )
        if isinstance(v, str):
            check(a.get("minLength", 0) <= len(v) <= a.get("maxLength", 200000))
        if "enum" in a:
            check(v in a["enum"])
        if a.get("format") == "uuid":
            uuid.UUID(v)


async def api(req, i):
    method, path, idem, status = routes[str(i)]
    requestId = uid()
    cookies = []
    origin = req.get("plyt_origin", BASE)

    def output(obj):
        if "lan_origin" in req.app:
            obj = client_urls(obj, origin, req.app["lan_origin"])
        return web.json_response(obj, status=int(status))

    try:
        if "Origin" in req.headers:
            permit(req.headers["Origin"] == origin)
        if i == 5:
            permit(req.headers.get("Origin") == origin)
        key = digest(req.headers.get("Authorization", "").removeprefix("Bearer "))
        s = D["sessions"].get(key, {})
        u = s.get("user") if s.get("until", 0) > time.time() else None
        check(u or i in (1, 2, 3, 4, 5, 64), 401, "UNAUTHORIZED")
        op = spec["paths"][path][method.lower()]
        b = {}
        if i == 47:
            form = await req.post()
            b = dict(usage=form["usage"], file=form["file"].file.read())
            check(b["usage"] in ["avatar", "room", "win", "lose", "cheer"])
        elif "requestBody" in op and req.can_read_body:
            b = await req.json()
            validate(b, op["requestBody"]["content"]["application/json"]["schema"])
            check(method != "PATCH" or b)
        elif op.get("requestBody", {}).get("required"):
            raise Failure(400, "INVALID_INPUT")
        if i == 4:
            check(origin == BASE, 400, "OAUTH_USE_PRIMARY")
            await prepare_exchange(req, b)
        async with lock:
            if u:
                permit(key in D["sessions"])
            if idem:
                ident = str(uuid.UUID(req.headers["Idempotency-Key"]))
                slot = "/".join([u, method, req.path, ident])
                fingerprint = digest(
                    json.dumps(
                        b,
                        sort_keys=True,
                        default=lambda x: hashlib.sha256(x).hexdigest(),
                    )
                )
                cached = D["keys"].get(slot)
                if cached and cached[0] > time.time():
                    check(cached[1] == fingerprint, 409, "KEY_REUSED")
                    return output(cached[2])
            data = await HANDLERS[i](RequestContext(i, req, u, key, b, cookies))
            result = dict(ok=True, requestId=requestId, data=data)
            if idem:
                D["keys"][slot] = [
                    time.time() + 86400,
                    fingerprint,
                    json.loads(json.dumps(result)),
                ]
            if method != "GET":
                save()
        resp = output(result)
        if i in (3, 4):
            resp.headers["Cache-Control"] = "no-store"
        if i == 4:
            resp.del_cookie("plyt_oauth", path="/api/v1/auth/oauth")
        if "oauth" in req:
            resp.set_cookie(
                "plyt_oauth",
                req["oauth"],
                path="/api/v1/auth/oauth",
                httponly=True,
                secure=True,
                samesite="Lax",
                max_age=300,
            )
        for val in cookies:
            resp.set_cookie(
                "plyt",
                val,
                path="/api/v1/auth",
                httponly=True,
                secure=True,
                samesite="Lax",
                max_age=604800 if val else 0,
            )
        return resp
    except (
        Failure,
        TypeError,
        KeyError,
        ValueError,
        AttributeError,
        web.HTTPRequestEntityTooLarge,
    ) as ex:
        n, code = (
            ex.args
            if isinstance(ex, Failure)
            else (
                (413, "FILE_TOO_LARGE")
                if isinstance(ex, web.HTTPRequestEntityTooLarge)
                else (400, "INVALID_INPUT")
            )
        )
        return web.json_response(
            dict(requestId=requestId, ok=False, error=dict(code=code, message=code)),
            status=n,
            headers={"Retry-After": "5"} if n == 429 else {},
        )

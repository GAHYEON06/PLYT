"""Transport validation, idempotency and response envelopes."""

from .common import Failure, check, digest, permit, uid
from .config import BASE, routes, spec, client_urls
from .context import RequestContext
from .database import D, save
from .registry import HANDLERS
from .auth import prepare_exchange
from .runtime import lock, throttle
from .security import active, principal
from aiohttp import web
import hashlib, json, time, uuid


def validate(b, s):
    if "oneOf" in s:
        check(isinstance(b, dict))
        choices = [x for x in s["oneOf"] if set(b) == set(x["required"])]
        check(len(choices) == 1)
        return validate(b, choices[0])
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
    req["operation"] = i
    method, path, idem, status = routes[str(i)]
    requestId = uid()
    cookies = []
    origin = req.get("plyt_origin", BASE)

    def output(obj):
        if req.get("online"):
            obj = client_urls(obj, origin, origin + "/join")
        elif i in (23,62,76) and origin == BASE and (BASE == "http://localhost:5218"):
            from .config import HERE
            if (HERE / "online.enabled").exists():
                from online import domain
                host = domain()
                if host:
                    obj = client_urls(obj, origin, "https://" + host + "/join")
        elif "lan_origin" in req.app:
            obj = client_urls(obj, origin, req.app["lan_origin"])
        return web.json_response(obj, status=int(status))

    try:
        if "Origin" in req.headers:
            permit(req.headers["Origin"] == origin)
        if i == 5:
            permit(req.headers.get("Origin") == origin)
        auth = req.headers.get("Authorization", "")
        check(auth in ("", "Bearer") or auth.startswith("Bearer "), 401, "UNAUTHORIZED")
        key = digest(auth[7:])
        s = D["sessions"].get(key, {})
        u = s.get("user") if active(key) else None
        check(u or i in (1, 2, 3, 4, 5, 64, 82), 401, "UNAUTHORIZED")
        if i == 82 and auth not in ("", "Bearer"):
            check(u, 401, "UNAUTHORIZED")
        if s.get("_desktop"):
            permit(i in (5, 6, 7, 10, 34, 35, 36, 37, 40, 41, 51, 86, 87))
        if u:
            principal.set(key)
        if i in (5, 64, 82):
            throttle(("public", i, req.remote), 60, 60)
        if u:
            throttle(("api", u), 300, 10)
            if i in (47, 53, 55, 57, 62, 81):
                throttle(
                    ("sensitive", u, i),
                    {47: 12, 53: 90, 55: 150, 57: 30, 62: 30, 81: 90}[i],
                    60,
                )
            elif method != "GET":
                throttle(("write", u), 120, 10)
        op = spec["paths"][path][method.lower()]
        b = {}
        if i == 32 and req.content_type == "multipart/form-data":
            form = await req.post()
            upload = form.get("file")
            check(len(form) == 2 and hasattr(upload, "file"))
            raw = upload.file.read(2_000_001)
            check(0 < len(raw) <= 2_000_000, 413, "FILE_TOO_LARGE")
            b = dict(
                clientEventId=str(uuid.UUID(form["clientEventId"])),
                filename=upload.filename,
                attachment=raw,
            )
        elif i == 47:
            check(req.content_type == "multipart/form-data")
            form = await req.post()
            check(len(form) == 2 and hasattr(form.get("file"), "file"))
            b = dict(usage=form["usage"], file=form["file"].file.read())
            check(b["usage"] in ["avatar", "room", "win", "lose", "cheer"])
        elif "requestBody" in op and req.can_read_body:
            limit = 262144 if i in (37, 38) else 65536
            check((req.content_length or 0) <= limit, 413, "FILE_TOO_LARGE")
            raw = bytearray()
            async for part in req.content.iter_chunked(16384):
                check(len(raw) + len(part) <= limit, 413, "FILE_TOO_LARGE")
                raw.extend(part)
            b = json.loads(raw.decode("utf8"))
            json.dumps(b, ensure_ascii=False, allow_nan=False).encode("utf8")
            validate(b, op["requestBody"]["content"]["application/json"]["schema"])
            check(method != "PATCH" or b)
        elif op.get("requestBody", {}).get("required"):
            raise Failure(400, "INVALID_INPUT")
        if i == 4:
            check(origin == BASE, 400, "OAUTH_USE_PRIMARY")
            await prepare_exchange(req, b)
        async with lock:
            if u:
                check(active(key), 401, "UNAUTHORIZED")
            if idem:
                ident = str(uuid.UUID(req.headers["Idempotency-Key"]))
                slot = "/".join([u, method, req.path, ident])
                fingerprint = digest(
                    json.dumps(
                        [b, req.query.get("streamId")] if i == 53 else b,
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
        RecursionError,
        UnicodeError,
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


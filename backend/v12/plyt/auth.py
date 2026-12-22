"""Email and OAuth login, session rotation and realtime tickets."""

from .access import me
from .desktop_bus import disconnect_channel, codes, channels
from .common import Failure, ack, at, check, digest, secret, uid
from .config import BASE
from .context import RequestContext
from .database import D
from .rtc import disconnect
from .runtime import pcs, sockets, throttle, tickets, links, rates
from .users import normalize
from aiohttp import ClientError
import asyncio, hashlib, hmac, oauth_flow, re, time


def session(u, cookies):
    access, refresh = secret(), secret()
    cookies.append(refresh)
    D["sessions"][digest(access)] = dict(
        authenticatedAt=time.time(),
        user=u,
        until=time.time() + 900,
        refresh=digest(refresh),
        expiry=time.time() + 604800,
    )
    return dict(accessToken=access, expiresIn=900)


def retire(key, replacement=None):
    for t, (owner, _) in list(tickets.items()):
        if owner == key:
            tickets.pop(t, None)
    for t, entry in list(links.items()):
        if entry[4].get("session") == key:
            if replacement:
                entry[4]["session"] = replacement
            else:
                links.pop(t, None)


async def revoke(key):
    retire(key)
    disconnect_channel(key)
    D["sessions"].pop(key, None)
    for ws, (_, s, _) in list(sockets.items()):
        if s == key:
            asyncio.create_task(ws.close())
    for cid, p in list(pcs.items()):
        if p["session"] == key:
            await disconnect(cid)


async def prepare_exchange(req, body):
    # Network I/O must not hold the global database and broadcast lock.
    throttle(("oauth-exchange", req.remote), 40, 60)
    provider = req.match_info["provider"]
    flow = oauth_flow.pending.get(body["state"])
    check(flow, 400, "OAUTH_FAILED")
    try:
        profile = await oauth_flow.exchange(
            provider, BASE, body["state"], body["code"], req.cookies.get("plyt_oauth")
        )
    except KeyError:
        raise Failure(400, "OAUTH_PROFILE_REQUIRED")
    except LookupError:
        raise Failure(503, "OAUTH_NOT_CONFIGURED")
    except (ValueError, ClientError, asyncio.TimeoutError):
        raise Failure(400, "OAUTH_FAILED")
    req["oauth_result"] = (profile, flow[5], flow[6])


async def dispatch(ctx: RequestContext):
    operation = ctx.operation
    req = ctx.request
    key = ctx.session_key
    body = ctx.body
    cookies = ctx.cookies
    params = ctx.request.match_info
    if operation in (1, 2):
        email = body["email"].strip().lower()
        check(
            re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email)
            and len(email) <= 254
            and 8 <= len(body["password"]) <= 128
        )
        throttle(("auth", req.remote), 40, 60)
        login_key = ("login", digest(email), req.remote)
        if operation == 2:
            throttle(login_key, 8, 300)
        user_id = D["emails"].get(email)
        if operation == 1:
            check(not user_id, 409, "EMAIL_TAKEN")
            name = normalize(body["name"])
            user_id = uid()
            salt = secret()
        else:
            salt = D["users"].get(user_id, {}).get("_salt", "missing")
        legacy = (
            operation == 2
            and user_id
            and D["users"][user_id].get("_hash")
            and not D["users"][user_id].get("_scryptV")
        )

        async def derive(salt, old=False):
            return (
                await asyncio.to_thread(
                    hashlib.scrypt,
                    body["password"].encode(),
                    salt=salt.encode(),
                    n=16384 if old else 32768,
                    maxmem=64 * 1024**2,
                    r=8,
                    p=1 if old else 3,
                )
            ).hex()

        hashed = await derive(salt, legacy)
        if operation == 1:
            D["emails"][email] = user_id
            D["users"][user_id] = dict(
                userId=user_id,
                email=email,
                name=name,
                bio="",
                _joined=at(),
                _salt=salt,
                _hash=hashed,
                _scryptV=2,
            )
        else:
            check(
                user_id
                and hmac.compare_digest(hashed, D["users"][user_id].get("_hash", "")),
                401,
                "INVALID_CREDENTIALS",
            )
            rates.pop(login_key, None)
            if legacy:
                salt = secret()
                D["users"][user_id].update(
                    _salt=salt, _hash=await derive(salt), _scryptV=2
                )
        return dict(me=me(user_id), **session(user_id, cookies))
    if operation in (3, 4):
        provider = params["provider"]
        check(provider in oauth_flow.providers)
        check(req.get("plyt_origin", BASE) == BASE, 400, "OAUTH_USE_PRIMARY")
        if operation == 3:
            throttle(("oauth-start", req.remote), 30, 60)
            intent = req.headers.get("X-PLYT-OAuth-Intent", "login")
            check(intent in ("login", "link", "unlink"))
            session_key = None
            if intent != "login":
                check(
                    ctx.user
                    and D["sessions"][key]["refresh"]
                    == digest(req.cookies.get("plyt", "")),
                    401,
                    "SESSION_EXPIRED",
                )
                session_key = key
                linked = provider in me(ctx.user)["providers"]
                check(linked == (intent == "unlink"), 409, "STATE_CONFLICT")
                if linked:
                    check(len(me(ctx.user)["providers"]) > 1, 409, "LAST_LOGIN_METHOD")
            try:
                info, browser = oauth_flow.start(
                    provider, BASE, body.get("returnPath", "/v1"), intent, session_key
                )
            except LookupError:
                raise Failure(503, "OAUTH_NOT_CONFIGURED")
            except OverflowError:
                raise Failure(429, "RATE_LIMITED")
            req["oauth"] = browser
            return info
        (subject, email), intent, session_key = req["oauth_result"]
        identity = provider + "/" + subject
        user_id = D["identities"].get(identity)
        if intent != "login":
            original = D["sessions"].get(session_key, {})
            check(
                original.get("expiry", 0) > time.time()
                and original["refresh"] == digest(req.cookies.get("plyt", "")),
                401,
                "SESSION_EXPIRED",
            )
            owner = original["user"]
            methods = me(owner)["providers"]
            if intent == "link":
                check(not user_id and provider not in methods, 409, "PROVIDER_IN_USE")
                check(D["users"][owner]["email"] == email, 409, "EMAIL_MISMATCH")
                D["identities"][identity] = owner
            else:
                check(user_id == owner, 409, "PROVIDER_MISMATCH")
                check(len(methods) > 1, 409, "LAST_LOGIN_METHOD")
                del D["identities"][identity]
                D["users"][owner]["_provider"] = me(owner)["providers"][0]
                for other, active in list(D["sessions"].items()):
                    if active["user"] == owner and other != session_key:
                        await revoke(other)
            user_id = owner
            await revoke(session_key)
        if not user_id:
            check(email not in D["emails"], 409, "LINK_REQUIRED")
            user_id = uid()
            name = normalize("PLYT_" + user_id[:10])
            D["emails"][email] = user_id
            D["identities"][identity] = user_id
            D["users"][user_id] = dict(
                userId=user_id,
                email=email,
                name=name,
                bio="",
                _provider=provider,
                _joined=at(),
            )
        return dict(me=me(user_id), **session(user_id, cookies))
    if operation == 5:
        current = next(
            (
                k
                for k, s in D["sessions"].items()
                if s["expiry"] > time.time()
                and s["refresh"] == digest(req.cookies.get("plyt", ""))
            ),
            None,
        )
        check(current, 401, "SESSION_EXPIRED")
        user_id = D["sessions"][current]["user"]
        updated = session(user_id, cookies)
        fresh = digest(updated["accessToken"])
        prior = D["sessions"][current]
        D["sessions"][fresh]["authenticatedAt"] = prior.get("authenticatedAt", 0)
        for field in ("_desktop", "_device"):
            if field in prior:
                D["sessions"][fresh][field] = prior[field]
        for code, (end, owner) in list(codes.items()):
            if owner == current:
                codes[code] = (end, fresh)
        for ws, (a, k, topics) in list(sockets.items()):
            if k == current:
                sockets[ws] = (a, fresh, topics)
        for pc in pcs.values():
            if pc["session"] == current:
                pc["session"] = fresh
        handle = prior.get("_desktop")
        if handle in channels:
            channels[handle].key = fresh
        retire(current, fresh)
        D["sessions"].pop(current)
        return updated
    if operation == 90:
        user = ctx.user
        current = D["sessions"][key]
        check(body["confirmUserId"] == user and
              current["refresh"] == digest(req.cookies.get("plyt", "")) and
              time.time() - current.get("authenticatedAt", 0) < 300,
              403, "REAUTH_REQUIRED")
        check(not any(room["ownerId"] == user and "_deleted" not in room
                      for room in D["rooms"].values()), 409, "TRANSFER_ROOMS")
        check(not any(s["publisher"]["userId"] == user and s["state"] != "ended"
                      for s in D["lives"].values()), 409, "LIVE_EXISTS")
        for other, session_data in list(D["sessions"].items()):
            if session_data["user"] == user:
                await revoke(other)
        for table in ("emails", "identities"):
            for identifier, owner in list(D[table].items()):
                if owner == user:
                    del D[table][identifier]
        for code, link in list(D["friendLinks"].items()):
            if link[0] == user:
                del D["friendLinks"][code]
        for edge in list(D["follow"]):
            if user in edge.split("/"):
                del D["follow"][edge]
        for room in D["rooms"].values():
            room["_members"].pop(user, None)
            room["memberCount"] = len(room["_members"])
        for clip in D["clips"].values():
            if clip["_owner"] == user:
                clip.update(visibility="private", _roomShared=False)
        D["users"][user] = dict(userId=user, name="탈퇴한 사용자", bio="", _closed=at())
        cookies.append("")
        return ack
    if operation == 6:
        await revoke(key)
        cookies.append("")
        return ack
    if operation == 81:
        t = secret()
        tickets[t] = (key, time.time() + 30)
        return dict(ticket=t, expiresInSec=30)

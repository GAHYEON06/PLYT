"""Explicit single-machine studio. Never used as a fallback by server.py."""
import asyncio
import hashlib
import os
from pathlib import Path
import secrets
import sqlite3
import time
import uuid
from contextlib import asynccontextmanager

from aiohttp import web
from access import Access
from replay import p
from server import create_app
from store import Store


class LocalCache:
    def __init__(self):
        self.values = {}

    async def set(self, key, value, ex):
        now = time.monotonic()
        self.values = {k: v for k, v in self.values.items() if v[0] > now}
        self.values[key] = (now + ex, str(value).encode())

    async def get(self, key):
        expiry, value = self.values.get(key, (0, None))
        return value if expiry > time.monotonic() else None

    async def exists(self, key):
        return await self.get(key) is not None

    async def delete(self, key):
        self.values.pop(key, None)


class StudioStore(Store):
    def __init__(self, root):
        self.root = root
        self.db = sqlite3.connect(root / 'studio.sqlite3')
        self.db.create_function('now', 0, time.time)
        self.redis = LocalCache()

    async def start(self):
        self.db.executescript("""
            PRAGMA foreign_keys=ON;
            CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,name TEXT,salt BLOB,password BLOB);
            CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,title TEXT,owner_id TEXT REFERENCES users,closed_at REAL);
            CREATE TABLE IF NOT EXISTS broadcasts(id TEXT PRIMARY KEY,room_id TEXT REFERENCES rooms,
                state TEXT,started_at REAL DEFAULT (now()),ended_at REAL);
            CREATE TABLE IF NOT EXISTS clips(id TEXT PRIMARY KEY,broadcast_id TEXT REFERENCES broadcasts,
                start_ms INTEGER,end_ms INTEGER,duration_ms INTEGER,created_at REAL DEFAULT (now()),
                owner_id TEXT REFERENCES users,deleted_at REAL);
            CREATE TABLE IF NOT EXISTS members(room_id TEXT REFERENCES rooms,user_id TEXT REFERENCES users,
                kicked_at REAL, PRIMARY KEY(room_id,user_id));
            CREATE TABLE IF NOT EXISTS invites(digest TEXT PRIMARY KEY,room_id TEXT REFERENCES rooms,
                expires_at REAL,used_by TEXT REFERENCES users);
        """)
        return await self.sql("SELECT id,title FROM rooms WHERE closed_at IS NULL")

    @asynccontextmanager
    async def ownership(self):
        try:
            with p.lock(self.root, '.studio', True):
                yield
        finally:
            self.db.close()

    async def sql(self, query, args=None):
        # Only internal statement templates are translated. Values stay bound.
        query = (query.replace('plyt_media.', '').replace('%s', '?').replace('::text', '')
                 .replace("now()+interval '10 minutes'", 'now()+600')
                 .replace('(extract(epoch from c.created_at)*1000)::bigint', 'CAST(c.created_at*1000 AS INTEGER)'))
        with self.db:
            return self.db.execute(query, args or ()).fetchall()

    async def redeem(self, user, token_hash):
        with self.db:
            row = self.db.execute("""SELECT i.room_id FROM invites i JOIN rooms r ON i.room_id=r.id
                WHERE digest=? AND used_by IS NULL AND expires_at>now() AND closed_at IS NULL
                AND owner_id<>?""", (token_hash, user)).fetchone()
            if not row or not self.db.execute("INSERT OR IGNORE INTO members VALUES (?,?,NULL)",
                                              (row[0], user)).rowcount:
                return []
            self.db.execute("UPDATE invites SET used_by=? WHERE digest=?", (user, token_hash))
            return [row]


class StudioAccess(Access):
    async def login(self, req):
        data = await req.json()
        if not isinstance(data, dict) or not all(isinstance(data.get(k, ''), str) for k in ('email','name','password')):
            raise web.HTTPBadRequest()
        email = data.get('email', '').strip().lower()
        password = data.get('password', '')
        name = data.get('name', '').strip()
        registering = req.path.endswith('/register')
        if not ('@' in email and len(email) <= 254 and 8 <= len(password) <= 256 and
                (not registering or 1 <= len(name) <= 50)):
            return web.json_response(dict(ok=False, error='이메일, 이름, 비밀번호(8~256자)를 확인하세요.'), status=400)
        now = time.monotonic()
        self.attempts = [t for t in getattr(self, 'attempts', []) if t > now - 60]
        if len(self.attempts) >= 30:
            raise web.HTTPTooManyRequests()
        self.attempts.append(now)
        rows = await self.db.sql('SELECT id,name,salt,password FROM users WHERE email=?', (email,))
        salt = rows[0][2] if rows and not registering else secrets.token_bytes(16)
        key = await asyncio.to_thread(hashlib.scrypt, password.encode(), salt=salt, n=16384, r=8, p=1)
        if registering:
            uid = str(uuid.uuid4())
            if not await self.db.sql('INSERT OR IGNORE INTO users VALUES (?,?,?,?,?) RETURNING id',
                                     (uid, email, name, salt, key)):
                return web.json_response(dict(ok=False, error='이미 가입한 이메일입니다.'), status=409)
        elif rows and secrets.compare_digest(rows[0][3], key):
            uid, name = rows[0][:2]
        else:
            return web.json_response(dict(ok=False, error='로그인 정보를 확인하세요.'), status=401)
        return await self.issue(dict(id=uid, email=email, name=name, role='member'))


def loopback_addresses(use_ipv4, use_ipv6):
    return ['127.0.0.1'] if use_ipv4 else []


if __name__ == '__main__':
    # aioice has no per-peer interface filter. Install this in the isolated
    # studio process only. Keep all ICE checks and consent probes enabled.
    import aioice.ice
    aioice.ice.get_host_addresses = loopback_addresses

    root = Path(os.environ['PLYT_STUDIO_DATA']).resolve()
    root.mkdir(parents=True, exist_ok=True)
    # Use socket readiness notifications for the Windows studio UDP traffic.
    web.run_app(create_app(root / 'media', store=StudioStore(root), access=StudioAccess),
                host='127.0.0.1', port=int(os.environ['PLYT_RTC_PORT']),
                loop=asyncio.SelectorEventLoop(), access_log=None)

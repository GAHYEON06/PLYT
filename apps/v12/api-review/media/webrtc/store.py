from contextlib import asynccontextmanager
import os
from pathlib import Path

import psycopg
from redis.asyncio import Redis


class Store:
    def __init__(self):
        self.dsn = os.getenv("PLYT_MEDIA_DSN", "dbname=plyt_dev")
        self.redis = Redis.from_url(os.getenv("PLYT_MEDIA_REDIS", "redis://127.0.0.1:6379/0"),
                                    socket_timeout=2, socket_connect_timeout=2)

    async def sql(self, query, args=None):
        async with await psycopg.AsyncConnection.connect(self.dsn, connect_timeout=4) as db:
            result = await db.execute(query, args)
            return await result.fetchall() if result.description else []

    async def start(self):
        await self.redis.ping()
        await self.sql(Path(__file__).with_name("schema.sql").read_text())
        return await self.sql("SELECT id::text,title FROM plyt_media.rooms WHERE closed_at IS NULL AND owner_id IS NOT NULL")

    async def open(self, room, title, user):
        return await self.sql("""INSERT INTO plyt_media.rooms(id,title,owner_id) VALUES (%s,%s,%s)
            ON CONFLICT DO NOTHING RETURNING id""", (room, title, user))

    async def publish(self, room, stream):
        await self.sql("""INSERT INTO plyt_media.broadcasts(id,room_id,state)
                          VALUES (%s,%s,'starting')""", (stream, room))

    async def finish(self, stream, state):
        await self.sql("""UPDATE plyt_media.broadcasts SET ended_at=now(),state=%s
                          WHERE id=%s AND ended_at IS NULL""", (state, stream))

    async def save(self, stream, clip, user):
        await self.sql("""INSERT INTO plyt_media.clips(id,broadcast_id,start_ms,end_ms,duration_ms,owner_id)
                          VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT(id) DO NOTHING""",
                       (clip['clipId'], stream, clip['startMs'], clip['endMs'], clip['durationMs'], user))

    async def clips(self, room, user):
        rows = await self.sql("""SELECT b.id::text,c.id::text,c.duration_ms,c.owner_id,
                 (extract(epoch from c.created_at)*1000)::bigint
                 FROM plyt_media.clips c JOIN plyt_media.broadcasts b ON b.id=c.broadcast_id
                 WHERE b.room_id=%s AND c.deleted_at IS NULL ORDER BY c.created_at DESC""", (room,))
        return [dict(streamId=s, clipId=c, durationMs=d, createdMs=t, ownerId=o, mine=o==user) for s,c,d,o,t in rows]

    @asynccontextmanager
    async def ownership(self):
        try:
            async with await psycopg.AsyncConnection.connect(self.dsn, autocommit=True) as db:
                cur = await db.execute("SELECT pg_try_advisory_lock(736482191)")
                if not (await cur.fetchone())[0]:
                    raise RuntimeError("Media database already has a gateway")
                yield
        finally:
            await self.redis.aclose()

    async def redeem(self, user, token_hash):
        return await self.sql("""WITH redeemed AS (
            UPDATE plyt_media.invites i SET used_by=%s FROM plyt_media.rooms r
            WHERE i.digest=%s AND i.used_by IS NULL AND i.expires_at>now()
              AND i.room_id=r.id AND r.closed_at IS NULL AND r.owner_id<>%s
              AND NOT EXISTS(SELECT 1 FROM plyt_media.members WHERE room_id=r.id AND user_id=%s)
            RETURNING i.room_id)
            INSERT INTO plyt_media.members(room_id,user_id) SELECT room_id,%s FROM redeemed
            ON CONFLICT DO NOTHING RETURNING room_id::text""", (user,token_hash,user,user,user))

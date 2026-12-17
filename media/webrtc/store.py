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
        return await self.sql("SELECT id::text,title FROM plyt_media.rooms WHERE closed_at IS NULL")

    async def open(self, room, title):
        return await self.sql("""INSERT INTO plyt_media.rooms(id,title) VALUES (%s,%s)
            ON CONFLICT DO NOTHING RETURNING id""", (room, title))

    async def publish(self, room, stream):
        await self.sql("""INSERT INTO plyt_media.broadcasts(id,room_id,state)
                          VALUES (%s,%s,'starting')""", (stream, room))

    async def finish(self, stream, state):
        await self.sql("""UPDATE plyt_media.broadcasts SET ended_at=now(),state=%s
                          WHERE id=%s AND ended_at IS NULL""", (state, stream))

    async def save(self, stream, clip):
        await self.sql("""INSERT INTO plyt_media.clips(id,broadcast_id,start_ms,end_ms,duration_ms)
                          VALUES (%s,%s,%s,%s,%s) ON CONFLICT(id) DO NOTHING""",
                       (clip['clipId'], stream, clip['startMs'], clip['endMs'], clip['durationMs']))

    async def clips(self, room):
        rows = await self.sql("""SELECT b.id::text,c.id::text,c.duration_ms,
                 (extract(epoch from c.created_at)*1000)::bigint
                 FROM plyt_media.clips c JOIN plyt_media.broadcasts b ON b.id=c.broadcast_id
                 WHERE b.room_id=%s ORDER BY c.created_at DESC""", (room,))
        return [dict(streamId=s, clipId=c, durationMs=d, createdMs=t) for s,c,d,t in rows]

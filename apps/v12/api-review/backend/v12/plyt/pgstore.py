"""One writer per database. Preserve dictionary insertion order across restarts."""

import json
from psycopg import sql

TABLES = "users emails identities sessions blocks follow friendLinks pairs rooms invites conversations lives jobs clips comments edits shares missions effects assets notifications keys cheers".split()


def table(key):
    if key not in TABLES:
        raise ValueError("Unknown collection: " + key)
    return sql.Identifier("public", key)


def schema(c):
    with c.transaction():
        c.execute("REVOKE CREATE ON SCHEMA public FROM PUBLIC")
        for key in TABLES:
            c.execute(
                sql.SQL(
                    "CREATE TABLE IF NOT EXISTS {} (id text PRIMARY KEY, body jsonb NOT NULL, position bigint NOT NULL)"
                ).format(table(key))
            )
            c.execute(
                sql.SQL(
                    "GRANT SELECT, INSERT, UPDATE, DELETE ON {} TO plyt_app"
                ).format(table(key))
            )


def writer(c):
    if not c.execute("SELECT pg_try_advisory_lock(120318)").fetchone()[0]:
        raise RuntimeError("PLYT database already has a writer")


def read_all(c):
    with c.transaction() as tx:
        if not tx.savepoint_name:
            c.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        return {
            k: dict(
                c.execute(
                    sql.SQL("SELECT id,body FROM {} ORDER BY position").format(table(k))
                )
            )
            for k in TABLES
        }


def flatten(data):
    return {
        (k, i): (
            json.dumps(v, ensure_ascii=False, allow_nan=False, separators=(",", ":")),
            p,
        )
        for k, items in data.items()
        for p, (i, v) in enumerate(items.items())
    }


class Store:
    def __init__(self, c):
        self.c = c
        writer(c)
        self.data = read_all(c)
        self.previous = flatten(self.data)

    def save(self, data):
        if set(data) - set(TABLES):
            raise ValueError("Unexpected collection")
        current = flatten(data)
        with self.c.transaction(), self.c.cursor() as cur:
            for k, i in self.previous.keys() - current.keys():
                cur.execute(
                    sql.SQL("DELETE FROM {} WHERE id=%s").format(table(k)), (i,)
                )
            for (k, i), pair in current.items():
                if self.previous.get((k, i)) != pair:
                    cur.execute(
                        sql.SQL(
                            "INSERT INTO {}(id,body,position) VALUES(%s,%s::jsonb,%s) ON CONFLICT(id) DO UPDATE SET body=excluded.body, position=excluded.position"
                        ).format(table(k)),
                        (i, *pair),
                    )
        self.previous = current

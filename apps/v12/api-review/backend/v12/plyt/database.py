"""Single writer with PostgreSQL persistence or isolated SQLite fallback."""

from .common import check
from .config import ROOT
from collections import defaultdict
import json, sqlite3, os

store = None
if (ROOT / "postgres.enabled").exists():
    from pg_local import connect, secret, APP
    from .pgstore import Store

    name = (ROOT / "postgres.enabled").read_text("ascii").strip()
    db = connect(os.environ.pop("PLYT_PG_PASSWORD", None) or secret(APP), name=name)
    store = Store(db)
    D = defaultdict(dict, store.data)
else:
    db = sqlite3.connect(ROOT / "dev.sqlite")
    db.execute("create table if not exists snapshot(id integer primary key, body text)")
    row = db.execute("select body from snapshot where id=1").fetchone()
    D = defaultdict(dict, json.loads(row[0]) if row else {})


def save():
    if store:
        try:
            store.save(D)
        except Exception:
            db.close()
            raise
        return
    with db:
        db.execute("replace into snapshot values (1,?)", (json.dumps(D),))


def get(table, key):
    check(key in D[table], 404, "NOT_FOUND")
    return D[table][key]

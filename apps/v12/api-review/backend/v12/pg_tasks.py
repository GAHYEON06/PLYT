"""Backup, migration and non-destructive restore to a fresh database."""

from contextlib import closing, contextmanager
import subprocess, sqlite3, os, json, uuid, sys
from pathlib import Path
from psycopg import sql
from pg_local import ROOT, BIN, PORT, ADMIN, APP, start, secret, connect
from plyt.pgstore import Store, schema, read_all

marker = ROOT / "postgres.enabled"
backups = ROOT / "backups"


def activate(name):
    tmp = marker.with_suffix(".new")
    tmp.write_text(name, "ascii")
    tmp.replace(marker)


def migrate(db, source):
    store = Store(db)
    if any(store.data.values()):
        raise RuntimeError("Target must be empty")
    if not source.is_file():
        print("No v1.2 SQLite file. Empty database.")
        return
    path = backups / (uuid.uuid4().hex + ".sqlite")
    with closing(
        sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)
    ) as src, closing(sqlite3.connect(path)) as dest:
        src.backup(dest)
        if dest.execute("pragma integrity_check").fetchall() != [("ok",)]:
            raise ValueError("SQLite integrity")
        rows = dest.execute("select id,body from snapshot").fetchall()
        if rows and (len(rows) != 1 or rows[0][0] != 1):
            raise ValueError("Unexpected SQLite format")
        data = json.loads(rows[0][1]) if rows else {}
    expected = {**store.data, **data}
    with db.transaction():
        store.save(expected)
        if read_all(db) != expected:
            raise ValueError("Migration mismatch")
    print(
        "PASS SQLite backup and migration",
        sum(map(len, expected.values())),
        "rows",
        path,
    )


def fresh(admin):
    name = "plyt_" + uuid.uuid4().hex
    admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    return name


def archive(name, adminpw, path=None):
    restore = path is not None
    if not restore:
        path = backups / (uuid.uuid4().hex + ".dump")
    subprocess.run(
        [
            BIN / ("pg_restore.exe" if restore else "pg_dump.exe"),
            "-h",
            "127.0.0.1",
            "-p",
            str(PORT),
            "-U",
            "plyt_admin",
            "-w",
            "-d",
            name,
            *(
                ["--single-transaction", "--exit-on-error", path]
                if restore
                else ["-Fc", "-f", path]
            ),
        ],
        env=dict(os.environ, PGPASSWORD=adminpw),
        check=True,
    )
    print("PASS", "restore" if restore else "backup", name, path)
    return path


def run(args):
    start()
    backups.mkdir(exist_ok=True)
    pw = secret(APP)
    adminpw = secret(ADMIN)
    if args == ["migrate"]:
        if marker.exists():
            raise RuntimeError("Already enabled")
        with connect(pw) as db:
            migrate(db, ROOT / "dev.sqlite")
            activate("plyt_v12")
        return
    name = marker.read_text("ascii").strip()
    with connect(pw, name=name) as db:
        current = Store(db)
        if args == ["backup"]:
            archive(name, adminpw)
        elif len(args) == 2 and args[0] == "restore":
            path = Path(args[1]).resolve(strict=True)
            if path.parent != backups or path.suffix != ".dump":
                raise ValueError("Only local PLYT backups")
            with connect(adminpw, "plyt_admin", "postgres") as admin:
                target = fresh(admin)
                archive(target, adminpw, path)
                with connect(pw, name=target) as restored:
                    Store(restored)
                archive(name, adminpw)
                activate(target)
        elif args == ["verify"]:
            print(
                "PASS PostgreSQL",
                db.execute(
                    "select current_database(),current_user,inet_server_port()"
                ).fetchone(),
                len(current.data),
                "tables",
                sum(map(len, current.data.values())),
                "rows",
            )
        else:
            raise ValueError("init | migrate | verify | backup | restore FILE")

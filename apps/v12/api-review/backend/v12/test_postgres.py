"""Run 88 API scenarios on both providers, then restore a populated backup."""

import tempfile, os, sys, subprocess
from pathlib import Path
from psycopg import sql
from pg_local import ADMIN, APP, secret, connect, start
from pg_tasks import fresh, archive, migrate, backups
from plyt.pgstore import Store, schema, read_all

start()
backups.mkdir(exist_ok=True)
pw, adminpw = secret(APP), secret(ADMIN)
flow = [sys.executable, "-u", str(Path(__file__).with_name("test_flow.py"))]
with tempfile.TemporaryDirectory() as folder, connect(
    adminpw, "plyt_admin", "postgres"
) as admin:
    source = Path(folder) / "test.sqlite"
    names = []
    try:
        for _ in range(3):
            names.append(fresh(admin))
        first, second, third = names
        for name in names[:2]:
            with connect(adminpw, "plyt_admin", name) as db:
                schema(db)
        subprocess.run(
            flow, env=dict(os.environ, PLYT_TEST_SQLITE=str(source)), check=True
        )
        with connect(pw, name=first) as db:
            migrate(db, source)
            data = read_all(db)
            assert data["users"] and data["conversations"] and data["clips"]
            with connect(pw, name=first) as other:
                assert not other.execute(
                    "select pg_try_advisory_lock(120318)"
                ).fetchone()[0]
                assert read_all(other) == data
                print("PASS concurrent reader, duplicate writer blocked")
            path = archive(first, adminpw)
            archive(third, adminpw, path)
            with connect(pw, name=third) as restored:
                assert read_all(restored) == data
            print("PASS restore exact match")
        subprocess.run(
            flow,
            env=dict(os.environ, PLYT_TEST_DB=second, PLYT_PG_PASSWORD=pw),
            check=True,
        )
        with connect(pw, name=second) as db:
            assert Store(db).data["users"]
            print("PASS PostgreSQL restart persistence")
    finally:
        for name in names:
            admin.execute(sql.SQL("DROP DATABASE {}").format(sql.Identifier(name)))

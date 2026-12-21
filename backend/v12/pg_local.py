"""Private Windows PostgreSQL cluster. Never changes a system service."""

import os, secrets, subprocess, tempfile
from pathlib import Path
import psycopg
from windows_runtime import ROOT, put, exclusive

BIN = Path(os.environ.get("PLYT_PG_BIN", r"C:\Program Files\PostgreSQL\18\bin"))
DATA = ROOT / "postgres18"
PORT = 55432
ADMIN = ROOT / "admin.dpapi"
APP = ROOT / "app.dpapi"


def secret(path):
    import ctypes as ct

    class Blob(ct.Structure):
        _fields_ = [("size", ct.c_uint32), ("ptr", ct.c_void_p)]

    new = not path.exists()
    raw = secrets.token_urlsafe(36).encode() if new else path.read_bytes()
    buf = ct.create_string_buffer(raw)
    src = Blob(len(raw), ct.addressof(buf))
    dst = Blob()
    lib = ct.windll.crypt32
    fn = lib.CryptProtectData if new else lib.CryptUnprotectData
    if not fn(ct.byref(src), None, None, None, None, 1, ct.byref(dst)):
        raise ct.WinError()
    result = ct.string_at(dst.ptr, dst.size)
    ct.windll.kernel32.LocalFree(ct.c_void_p(dst.ptr))
    if new:
        path.write_bytes(result)
        return raw.decode()
    return result.decode()


def start():
    ctl = [BIN / "pg_ctl.exe", "-D", DATA]
    if subprocess.run(ctl + ["status"], stdout=subprocess.DEVNULL).returncode:
        subprocess.run(
            ctl + ["-l", ROOT / "postgres.log", "-w", "start"],
            check=True,
            stdin=subprocess.DEVNULL,
        )


def connect(password, user="plyt_app", name="plyt_v12"):
    return psycopg.connect(
        host="127.0.0.1",
        port=PORT,
        dbname=name,
        user=user,
        password=password,
        connect_timeout=5,
        autocommit=True,
    )


def prepare():
    if not (ROOT / "postgres.enabled").exists():
        return
    start()
    os.environ["PLYT_PG_PASSWORD"] = secret(APP)
    with connect(
        os.environ["PLYT_PG_PASSWORD"],
        name=(ROOT / "postgres.enabled").read_text("ascii").strip(),
    ) as c:
        c.execute("select 1 from public.users limit 1")


def setup():
    ROOT.mkdir(exist_ok=True, parents=True)
    admin = secret(ADMIN)
    if not (DATA / "PG_VERSION").exists():
        with tempfile.NamedTemporaryFile("w", delete=False, dir=ROOT) as f:
            f.write(admin + "\n")
        try:
            subprocess.run(
                [
                    BIN / "initdb.exe",
                    "-D",
                    DATA,
                    "-U",
                    "plyt_admin",
                    "-A",
                    "scram-sha-256",
                    "--pwfile",
                    f.name,
                    "-E",
                    "UTF8",
                    "--locale=C",
                ],
                check=True,
            )
        finally:
            Path(f.name).unlink()
        with (DATA / "postgresql.conf").open("a", encoding="ascii") as f:
            f.write(f"\nlisten_addresses='127.0.0.1'\nport={PORT}\n")
    start()
    password = secret(APP)
    with connect(admin, "plyt_admin", "postgres") as c:
        if not c.execute("select 1 from pg_roles where rolname='plyt_app'").fetchone():
            from psycopg import sql

            c.execute(
                sql.SQL("CREATE ROLE plyt_app LOGIN PASSWORD {}").format(
                    sql.Literal(password)
                )
            )
        if not c.execute(
            "select 1 from pg_database where datname='plyt_v12'"
        ).fetchone():
            c.execute("CREATE DATABASE plyt_v12")
    with connect(admin, "plyt_admin") as c:
        from plyt.pgstore import schema

        schema(c)
    print("PASS local cluster, database and role")


if __name__ == "__main__":
    import sys

    with exclusive():
        if sys.argv[1:] == ["init"]:
            setup()
        else:
            from pg_tasks import run

            run(sys.argv[1:])

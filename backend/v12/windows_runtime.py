"""Shared Windows settings and preflight. Importing this module never opens a DB."""

from pathlib import Path
import contextlib, importlib.metadata, json, os, shutil, socket, subprocess, sys, tempfile, urllib.request
import msvcrt

HERE = Path(__file__).resolve().parent
# Support a sibling front checkout or a backend worktree inside the web repository.
default_front = HERE.parents[2] / "PLYT-front" / "frontend"
nested_front = HERE.parents[2] / "frontend"
if not default_front.is_dir() and (nested_front / "src/routes.json").is_file():
    default_front = nested_front
FRONT = Path(os.environ.get("PLYT_FRONTEND", default_front)).resolve()
HOME = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "PLYT"
ROOT = Path(os.environ.get("PLYT_DATA", HOME / "v12")).resolve()
CONTROL = ROOT / ".runtime"
PORT = int(os.getenv("PLYT_PORT", "18128"))
WEB = int(os.getenv("PLYT_WEB_PORT", "5218"))
TARGET = f"http://127.0.0.1:{PORT}"
ORIGIN = f"http://localhost:{WEB}"
VITE = FRONT / "node_modules/vite/bin/vite.js"
CLIENT = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def put(path, data):
    tmp = path.with_suffix(".new")
    tmp.write_text(json.dumps(data), encoding="utf8")
    tmp.replace(path)


def read(path):
    try:
        return json.loads(path.read_text(encoding="utf8"))
    except (OSError, ValueError):
        return {}


@contextlib.contextmanager
def exclusive():
    CONTROL.mkdir(parents=True, exist_ok=True)
    with (CONTROL / "instance.lock").open("a+b") as f:
        f.seek(0)
        try:
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            raise RuntimeError(
                "Already running for this data folder. Use status or stop."
            ) from exc
        try:
            yield
        finally:
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)


def available(port, host):
    for family, kind, proto, _, address in socket.getaddrinfo(
        host, port, type=socket.SOCK_STREAM
    ):
        with socket.socket(family, kind, proto) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            try:
                sock.bind(address)
            except OSError as exc:
                raise RuntimeError(
                    f"Port {port} unavailable on {host}. No other process was stopped."
                ) from exc


def check_ports():
    if WEB == PORT or not all(1024 <= p <= 65535 for p in [WEB, PORT]):
        raise RuntimeError("Choose two different non-system ports.")
    available(PORT, "127.0.0.1")
    available(WEB, "localhost")


def check():
    if sys.version_info < (3, 10):
        raise RuntimeError("Python 3.10+ required")
    print(
        "Python",
        sys.version.split()[0],
        sys.executable,
        "venv:",
        sys.prefix != sys.base_prefix,
    )
    for module in ["aiohttp", "aiortc", "av", "pyOpenSSL", "aioice"]:
        print(module, importlib.metadata.version(module))
    import aiohttp, aiortc, av, OpenSSL, sqlite3

    for binary, flag in [
        ("node", "-v"),
        ("ffmpeg", "-version"),
        ("ffprobe", "-version"),
    ]:
        path = shutil.which(binary)
        if not path:
            raise RuntimeError(f"{binary} is missing from PATH")
        data = subprocess.check_output([path, flag], timeout=12)
        print(binary, path, data.splitlines()[0].decode(errors="replace")[:65])
    if not VITE.exists():
        raise RuntimeError("Run npm ci in " + str(FRONT))
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            "await Promise.all(['vite','react','react-dom','ws','hls.js'].map(x=>import.meta.resolve(x)))",
        ],
        cwd=FRONT,
        check=True,
        timeout=15,
    )
    if json.loads((FRONT / "src/routes.json").read_text("utf8")) != json.loads(
        (HERE / "routes.json").read_text("utf8")
    ):
        raise RuntimeError("Frontend and server route tables differ")
    ROOT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryFile(dir=ROOT) as f:
        f.write(b"write-test")
    free = shutil.disk_usage(ROOT).free
    print(f"Data: {ROOT} | free: {free / 2**30:.1f} GiB")
    if free < 512 * 2**20:
        raise RuntimeError("Less than 512 MiB free for the development server")
    if any(p.name.lower().startswith("onedrive") for p in ROOT.parents):
        print("WARNING: This custom data path may be synced by OneDrive.")
    if (ROOT / "postgres.enabled").exists():
        from pg_local import prepare

        prepare()
        print("PostgreSQL ready")
    elif (ROOT / "dev.sqlite").is_file():
        with contextlib.closing(
            sqlite3.connect((ROOT / "dev.sqlite").as_uri() + "?mode=ro", uri=True)
        ) as db:
            if db.execute("PRAGMA quick_check").fetchone() != ("ok",):
                raise RuntimeError("SQLite quick_check failed")
    print("Preflight OK")

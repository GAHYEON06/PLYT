"""Local Windows user-bound OAuth credential store. No provider credentials in source."""

import ctypes as ct
import getpass, json, os, sys, tempfile
from pathlib import Path


def protect(raw, encrypt):
    class Blob(ct.Structure):
        _fields_ = [("size", ct.c_uint32), ("ptr", ct.c_void_p)]

    buf = ct.create_string_buffer(raw)
    src = Blob(len(raw), ct.addressof(buf))
    dst = Blob()
    lib = ct.windll.crypt32
    fn = lib.CryptProtectData if encrypt else lib.CryptUnprotectData
    if not fn(ct.byref(src), None, None, None, None, 1, ct.byref(dst)):
        raise ct.WinError()
    try:
        return ct.string_at(dst.ptr, dst.size)
    finally:
        ct.windll.kernel32.LocalFree(ct.c_void_p(dst.ptr))


def location(provider):
    if provider not in ("google", "kakao"):
        raise ValueError()
    root = Path(os.environ.get("PLYT_DATA", Path.home() / ".plyt-v12"))
    return root / ("oauth-" + provider + ".dpapi")


def read(provider):
    prefix = "PLYT_" + provider.upper()
    pair = [os.getenv(prefix + k, "").strip() for k in ("_ID", "_SECRET")]
    if not any(pair) and sys.platform == "win32":
        try:
            pair = json.loads(protect(location(provider).read_bytes(), False))
        except (OSError, ValueError):
            raise LookupError() from None
    if (
        not isinstance(pair, list)
        or len(pair) != 2
        or not all(
            isinstance(v, str) and v and not any(c.isspace() for c in v) for v in pair
        )
    ):
        raise LookupError()
    return pair


def write(provider, pair):
    path = location(provider)
    path.parent.mkdir(exist_ok=True, parents=True)
    payload = protect(json.dumps(pair).encode(), True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temp.write(payload)
    Path(temp.name).replace(path)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "setup":
        if not sys.stdin.isatty():
            raise SystemExit("Interactive console required")
        provider = input("Provider (google/kakao): ").strip().lower()
        path = location(provider)
        if path.exists() and input("Replace existing credentials? (yes/no) ") != "yes":
            raise SystemExit()
        pair = [
            getpass.getpass(label).strip()
            for label in ("Client ID (Kakao REST API key): ", "Client secret: ")
        ]
        if not all(v and not any(c.isspace() for c in v) for v in pair):
            raise SystemExit("Invalid credentials")
        write(provider, pair)
    for provider in ("google", "kakao"):
        try:
            read(provider)
        except LookupError:
            status = "NOT CONFIGURED"
        else:
            status = "CONFIGURED (not verified)"
        print(provider, status, "http://localhost:5218/auth/callback/" + provider)

"""Identifiers, timestamps, field selection and API errors."""

from datetime import datetime, timezone
import hashlib, secrets, time, uuid


def uid():
    return str(uuid.uuid4())


def secret():
    return secrets.token_urlsafe(32)


def digest(x):
    return hashlib.sha256(x.encode()).hexdigest()


def at(sec=0):
    return (
        datetime.fromtimestamp(time.time() + sec, timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def subset(d, keys):
    return {k: d[k] for k in keys.split() if k in d}


def public(d):
    return {k: v for k, v in d.items() if not k.startswith("_")}


class Failure(Exception):
    pass


def check(ok, status=400, code="INVALID_INPUT"):
    if not ok:
        raise Failure(status, code)


def permit(ok):
    check(ok, 403, "FORBIDDEN")


def conflict(ok):
    check(ok, 409, "STATE_CONFLICT")


def text(b, k, size=1000):
    s = b[k].strip()
    check(0 < len(s) <= size)
    return s


ack = {"done": True}

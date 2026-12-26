"""Asynchronous clip encoding, registration and notifications."""

from .common import at, public, check
from .config import ROOT
from .database import D, save
from .events import emit
from .media_bridge import pipeline
from .clip_effects import compose
from .notifications import notify
from .runtime import lock
import asyncio, errno, logging, shutil, time, subprocess

# The database is the durable queue. Never run two FFmpeg jobs for one live.
running = {}
MAX_ACTIVE = 2
MAX_PENDING = 32
MAX_PER_USER = 4
MIN_FREE = 256 * 1024**2


def capacity(owner):
    pending = [x for x in D["jobs"].values() if x["status"] in ("queued", "encoding")]
    check(
        len(pending) < MAX_PENDING
        and sum(x["_owner"] == owner for x in pending) < MAX_PER_USER,
        429,
        "CLIP_QUEUE_FULL",
    )
    storage_available()


def storage_available():
    check(shutil.disk_usage(ROOT).free >= MIN_FREE, 507, "STORAGE_FULL")


def reserve(live, edit, j):
    root = ROOT / live
    path = root / "edits" / edit / "edit.json"
    try:
        with pipeline.lock(root):
            meta = pipeline.read(path)
            check(meta["expiresAt"] > time.time(), 410, "EDIT_EXPIRED")
            pipeline.atomic(
                path, dict(meta, pendingJob=j, expiresAt=time.time() + 3600)
            )
    except FileNotFoundError:
        check(False, 410, "EDIT_EXPIRED")
    except OSError as exc:
        check(exc.errno != errno.ENOSPC, 507, "STORAGE_FULL")
        check(False, 409, "REPLAY_NOT_READY")


def release(job):
    path = ROOT / job["_live"] / "edits" / job["_edit"] / "edit.json"
    try:
        meta = pipeline.read(path)
        if meta.get("pendingJob") != job["jobId"]:
            return
        meta.pop("pendingJob")
        meta["expiresAt"] = time.time() + (3600 if job["status"] == "failed" else 0)
        pipeline.atomic(path, meta)
    except FileNotFoundError:
        pass
    except (ValueError, OSError):
        logging.exception("Clip snapshot release failed")


def recover():
    for live in D["lives"]:
        root = ROOT / live
        for path in (root / "edits").glob("*/edit.json"):
            try:
                meta = pipeline.read(path)
                key = meta.get("pendingJob")
                if key and D["jobs"].get(key, {}).get("status") not in (
                    "queued",
                    "encoding",
                ):
                    meta.pop("pendingJob")
                    pipeline.atomic(path, meta)
            except (OSError, ValueError):
                logging.warning("Unreadable edit %s", path)
        for path in (root / "clips").glob("encoding-*"):
            if path.is_dir():
                shutil.rmtree(path, ignore_errors=True)
    for job in D["jobs"].values():
        if job["status"] == "encoding":
            job["status"] = "queued"
    save()
    schedule()


def schedule():
    for j, job in D["jobs"].items():
        if len(running) >= MAX_ACTIVE:
            break
        l = job["_live"]
        if job["status"] == "queued" and l not in running:
            running[l] = asyncio.create_task(encode(j))


async def drain():
    while running:
        await asyncio.gather(*list(running.values()))


async def encode(j):
    job = D["jobs"][j]
    u, l, b = job["_owner"], job["_live"], job["_body"]
    try:
        async with lock:
            job["status"] = "encoding"
            save()
            emit(u, "clip.job", public(job))
        error = None
        try:
            z = await asyncio.to_thread(
                pipeline.extract,
                ROOT / l,
                job["_edit"],
                j,
                b["startMs"],
                b["endMs"],
                compose if b.get("includeEffects") else None,
            )
        except FileNotFoundError:
            error = "SOURCE_MISSING"
        except subprocess.TimeoutExpired:
            error = "ENCODE_TIMEOUT"
        except OSError as exc:
            error = "STORAGE_FULL" if exc.errno == errno.ENOSPC else "ENCODE_FAILED"
        except (ValueError, subprocess.CalledProcessError, StopIteration):
            error = "SOURCE_INVALID"
        except Exception:
            logging.exception("Encoding failed for %s", j)
            error = "ENCODE_FAILED"
        async with lock:
            if error:
                job.update(status="failed", failureCode=error)
            else:
                k = z["clipId"]
                D["clips"][k] = dict(
                    clipId=k,
                    streamId=l,
                    _owner=u,
                    title=b["title"],
                    durationMs=z["durationMs"],
                    visibility="private",
                    _room=job["_room"],
                    _likes={},
                    _comments={},
                    _path=str(ROOT / l / "clips" / k),
                    createdAt=at(),
                )
                job.update(status="ready", clipId=k)
                notify(u, "clipReady", k, u)
            save()
            release(job)
            emit(u, "clip.job", public(job))
    finally:
        running.pop(l, None)
        if job["status"] != "encoding":
            schedule()

"""Maintenance, job recovery and graceful shutdown."""

from .auth import revoke
from .common import at
from .config import ROOT
from .database import D, save
from .jobs import recover, drain
from .media_bridge import pipeline
from .rtc import finish
from .runtime import links, lock, sockets, streams, tickets
import asyncio, oauth_flow, shutil, time


async def maintain():
    while True:
        await asyncio.sleep(60)
        async with lock:
            for k, v in list(oauth_flow.pending.items()):
                if v[3] <= time.time():
                    oauth_flow.pending.pop(k)
            for k, v in list(D["sessions"].items()):
                if v["expiry"] <= time.time():
                    await revoke(k)
            for k, v in list(links.items()):
                if v[0] <= time.time():
                    links.pop(k)
            for k, v in list(tickets.items()):
                if v[1] <= time.time():
                    tickets.pop(k)
            for k, v in list(D["keys"].items()):
                if v[0] <= time.time():
                    del D["keys"][k]
            for r, o in list(D["rooms"].items()):
                if o.get("restoreUntil", "~") <= at():
                    del D["rooms"][r], D["conversations"][o["conversationId"]]
                    for table in ["invites", "lives"]:
                        for k, v in list(D[table].items()):
                            if v["roomId"] == r:
                                del D[table][k]
            for l in D["lives"]:
                # A Windows file handle may have prevented cleanup at broadcast end.
                if D["lives"][l]["state"] == "ended" and (ROOT / l / "live").exists():
                    shutil.rmtree(ROOT / l / "live", ignore_errors=True)
                if (ROOT / l / "edits").exists():
                    pipeline.cleanup(ROOT / l)
            save()


async def lifecycle(app):
    for l, x in D["lives"].items():
        if x["state"] != "ended":
            await finish(l)
    recover()
    task = asyncio.create_task(maintain())
    yield
    task.cancel()
    await drain()
    for ws in list(sockets):
        await ws.close()
    for l in list(streams):
        await finish(l)
    save()

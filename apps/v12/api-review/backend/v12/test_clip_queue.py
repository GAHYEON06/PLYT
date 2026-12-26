"""Windows isolated queue integration, including durable restart and real FFmpeg."""

from contextlib import asynccontextmanager
import asyncio, os, sys, tempfile, subprocess, shutil, time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch


async def run(mode):
    from plyt import jobs, clips, recording, rtc, lifecycle, streams
    from plyt.database import D, db, save
    from plyt.config import ROOT
    from plyt.common import Failure, uid
    from plyt.media_bridge import pipeline as p
    from plyt.context import RequestContext

    if mode == "resume":
        async with asynccontextmanager(lifecycle.lifecycle)(None):
            await jobs.drain()
            assert len(D["clips"]) == 3
            assert all(j["status"] == "ready" for j in D["jobs"].values())
            assert len(list(ROOT.glob("*/clips/*/clip.mp4"))) == 3
            assert not list(ROOT.glob("*/clips/encoding-*"))
            assert sum(map(len, D["notifications"].values())) == 3
        db.close()
        print(
            "PASS new process recovered queued, encoding and published output exactly once"
        )
        return

    source = ROOT / "pattern.mp4"
    subprocess.run(
        p.FF
        + [
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=160x90:rate=30:duration=6",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=6",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            str(source),
        ],
        check=True,
    )
    users = [uid() for _ in range(4)]
    for u in users:
        D["users"][u] = dict(userId=u, name=u)
    lives = [uid(), uid()]
    for l in lives:
        D["rooms"][l] = dict(roomId=l, title="Queue", conversationId=uid(), _members=users)
        streams.register(l, D["rooms"][l], users[0], {})
        D["lives"][l].update(state="live", _generation=uid())
        p.record(ROOT / l, source)

    async def submit(l, u, title):
        def ctx(i, params):
            return RequestContext(
                i,
                SimpleNamespace(match_info=params, query={}),
                u,
                "",
                dict(title=title, startMs=500, endMs=3000),
                [],
            )

        edit = await recording.dispatch(ctx(53, dict(liveId=l)))
        job = await clips.dispatch(ctx(55, dict(editId=edit["editId"])))
        return D["jobs"][job["jobId"]]

    if mode == "seed":
        with patch.object(clips, "schedule"):
            a, b, c = [await submit(lives[0], users[0], str(i)) for i in range(3)]
        for j in [a, b]:
            j["status"] = "encoding"
        root = ROOT / lives[0]
        p.extract(root, a["_edit"], a["jobId"], 500, 3000)
        (root / "clips" / "encoding-stale").mkdir()
        save()
        db.close()
        return

    l = lives[0]
    with patch.object(shutil, "disk_usage", return_value=SimpleNamespace(free=1)):
        try:
            jobs.capacity(users[0])
        except Failure as e:
            assert e.args[0] == 507
        else:
            raise AssertionError("disk quota")
    async with jobs.lock:
        batch = [await submit(live, u, "same") for live in lives for u in users]
        assert len(jobs.running) == 2
        assert (await submit(l, users[0], "same")) is batch[0]
        for i in range(2):
            batch.append(await submit(l, users[0], str(i)))
        try:
            jobs.capacity(users[0])
        except Failure as e:
            assert e.args[0] == 429
        else:
            raise AssertionError("user quota")
        with patch.object(jobs, "MAX_PENDING", 10):
            try:
                jobs.capacity(users[1])
            except Failure as e:
                assert e.args[0] == 429
            else:
                raise AssertionError("queue quota")

        def folder(j):
            return ROOT / j["_live"] / "edits" / j["_edit"]

        path = folder(batch[1]) / "edit.json"
        p.atomic(path, dict(p.read(path), expiresAt=time.time() - 1))
        p.cleanup(ROOT / l)
        assert path.exists()
        (folder(batch[-1]) / "00000000.ts").unlink()
        (folder(batch[-2]) / "00000000.ts").unlink()
        (folder(batch[-2]) / "00000000.ts").write_bytes(b"broken")
        for live in lives:
            await rtc.finish(live)
        assert not any((ROOT / live / "live").exists() for live in lives)
    await jobs.drain()
    assert batch[-1]["failureCode"] == "SOURCE_MISSING"
    assert batch[-2]["failureCode"] == "SOURCE_INVALID"
    assert len(D["clips"]) == 8, batch
    for live in lives:
        p.cleanup(ROOT / live)
    assert all(not folder(j).exists() for j in batch[:8])
    assert all(folder(j).exists() for j in batch[8:])
    for clip in D["clips"].values():
        assert abs(clip["durationMs"] - 2500) < 80 and clip["visibility"] == "private"
        assert (Path(clip["_path"]) / "thumbnail.jpg").stat().st_size > 0
    print(
        "PASS 2 broadcasts, 4 viewers, 8 completed after live end, duplicate, expiry, corruption, missing source, cleanup, disk and queue limits"
    )
    db.close()


if __name__ == "__main__":
    if len(sys.argv) == 1:
        for modes in [("batch",), ("seed", "resume")]:
            with tempfile.TemporaryDirectory() as root:
                for mode in modes:
                    subprocess.run(
                        [sys.executable, __file__, mode],
                        env=dict(os.environ, PLYT_DATA=root),
                        check=True,
                    )
    else:
        assert Path(os.environ["PLYT_DATA"]).parent == Path(tempfile.gettempdir())
        asyncio.run(run(sys.argv[1]))

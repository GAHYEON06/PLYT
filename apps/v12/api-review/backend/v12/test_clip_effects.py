"""Real FFmpeg round trip, isolated source, deterministic frame checks."""

import tempfile, os, subprocess, uuid, time
from pathlib import Path
from types import SimpleNamespace
import av
from PIL import Image


def run():
    from plyt.clip_effects import remember, snapshot, compose, ROOT, pipeline as p

    uid = lambda: str(uuid.uuid4())
    root = ROOT / uid()
    src = ROOT / "source.mp4"
    subprocess.run(
        p.FF
        + [
            "-f",
            "lavfi",
            "-i",
            "color=white:size=640x360:rate=30:duration=9",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=9",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            str(src),
        ],
        check=True,
    )
    p.record(root, src)
    rec = SimpleNamespace()

    def put(ms, kind, **fields):
        rec.video_ms = ms
        remember(rec, dict(kind=kind, **fields))

    asset = uid()
    Image.new("RGB", (90, 90), "blue").save(ROOT / (asset + ".png"))
    line = dict(
        strokeId="one", points=[[0.1, 0.3], [0.9, 0.3]], color="#ff0000", width=22
    )
    put(600, "stroke", **line)
    put(1900, "remove", strokeId="one")
    put(2200, "ink")
    put(2800, "stroke", **line)
    put(3200, "clear")
    put(4400, "custom", assetId=asset)
    put(5200, "stone")
    put(6400, "cheer")
    edit = p.begin(root)
    e = edit["editId"]
    snapshot(rec, root / "edits" / e, edit["anchorMs"])
    put(7100, "ink")

    def cut(start, end, fx):
        t = time.monotonic()
        info = p.extract(root, e, uid(), start, end, compose if fx else None)
        dest = root / "clips" / info["clipId"]
        assert not (dest / "effects.mkv").exists()
        assert (dest / "thumbnail.jpg").stat().st_size
        print("cut", start, end, fx, round(time.monotonic() - t, 2), "s")
        with av.open(str(dest / "clip.mp4")) as c:
            assert c.streams.audio and abs(c.duration / 1000 - (end - start)) < 140
            return [x.to_image() for x in c.decode(video=0)]

    frames = cut(1300, 7900, True)

    def pixel(ms, x=0.5, y=0.3):
        return frames[round((ms - 1300) * 0.03)].getpixel(
            (round(x * 640), round(y * 360))
        )

    for ms in [1400, 1800, 2000, 3000, 3300]:
        print(ms, pixel(ms))
    assert pixel(1400)[1] < 140 and pixel(1800)[1] < 140 and pixel(2000)[1] > 220
    assert pixel(3000)[1] < 140 and pixel(3300)[1] > 220
    assert pixel(2600, 0.5, 0.5)[0] < 120 and pixel(4300, 0.5, 0.5)[0] > 225
    assert pixel(4800, 0.77, 0.65)[0] < 120
    assert pixel(6100, 0.5, 0.5)[1] < 225
    assert pixel(7300, 0.77, 0.56)[1] < 180 and pixel(7300, 0.5, 0.5)[0] > 230
    frames = cut(1300, 7900, False)
    assert pixel(1400)[1] > 225 and pixel(2600, 0.5, 0.5)[0] > 225
    frames = cut(2400, 3900, True)
    assert frames[1].getpixel((320, 180))[0] < 120
    print(
        "PASS trim, early strokes, removal, clear, ink, PNG, stone, cheer, audio, thumbnail, original and repeated export"
    )

    if os.getenv("PLYT_LONG_FX"):
        root = ROOT / uid()
        long = ROOT / "long.mp4"
        subprocess.run(
            p.FF + ["-stream_loop", "14", "-i", str(src), "-c", "copy", str(long)],
            check=True,
        )
        p.record(root, long)
        edit = p.begin(root)
        e = edit["editId"]
        end = edit["anchorMs"]
        start = end - 120000
        rec = SimpleNamespace()
        put(start - 500, "stroke", **line)
        put(start + 2000, "remove", strokeId="one")
        put(start + 59000, "ink")
        put(end - 1000, "cheer")
        snapshot(rec, root / "edits" / e, end)
        then = time.monotonic()
        info = p.extract(root, e, uid(), start, end, compose)
        folder = root / "clips" / info["clipId"]
        with av.open(str(folder / "clip.mp4")) as c:
            for ms, x, y, channel in [
                (100, 0.5, 0.3, 1),
                (60000, 0.5, 0.5, 0),
                (119700, 0.77, 0.6, 1),
            ]:
                c.seek(ms * 1000)
                frame = next(v for v in c.decode(video=0) if v.time >= ms / 1000)
                assert (
                    frame.to_image().getpixel((int(x * 640), int(y * 360)))[channel]
                    < 180
                )
        assert Image.open(folder / "thumbnail.jpg").getpixel((240, 135))[0] < 160
        print(
            "PASS 120 seconds, first, middle, last, composited thumbnail",
            round(time.monotonic() - then, 2),
            "s",
        )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["PLYT_DATA"] = tmp
        run()

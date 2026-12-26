"""Per-publisher media clock, immutable edit snapshots and sparse alpha video."""

from collections import deque
from fractions import Fraction
import re, time, av
from PIL import Image
from native.visuals import Scene, decode
from .config import ROOT
from .media_bridge import pipeline


def remember(rec, effect):
    ms = getattr(rec, "video_ms", None)
    if ms is None:
        return
    if not hasattr(rec, "effects"):
        rec.effects = deque(maxlen=1600)
        rec.effect_times = deque()
    times = rec.effect_times
    while times and times[0] <= ms - 1000:
        times.popleft()
    if effect["kind"] not in ("remove", "clear"):
        if len(times) >= 8:
            return
        times.append(ms)
    while rec.effects and rec.effects[0][0] < ms - 140000:
        rec.effects.popleft()
    rec.effects.append((ms, effect))


def snapshot(rec, folder, anchor):
    # Keep pre-roll for strokes and animations crossing the left trim boundary.
    rows = [r for r in getattr(rec, "effects", ()) if anchor - 130000 <= r[0] < anchor]
    if rows:
        pipeline.atomic(folder / "effects.json", rows)


def asset(p):
    key = p.get("assetId", "")
    if re.fullmatch("[a-f0-9-]{36}", key):
        try:
            with (ROOT / (key + ".png")).open("rb") as f:
                return decode(f.read(4194305))
        except (OSError, ValueError, Image.DecompressionBombError):
            pass
    return None


class Track(Scene):
    def draw(self, x, y, frame):
        self.canvas.paste(frame, (x, y))

    def apply(self, ms, p):
        kind = p["kind"]
        if kind == "clear":
            self.lines.clear()
        elif kind == "remove":
            self.lines.pop(p["strokeId"], None)
        elif kind == "stroke":
            if len(self.lines) >= 8:
                self.lines.pop(next(iter(self.lines)))
            self.lines[p["strokeId"]] = (ms / 1000, p)
        else:
            self.fx = (ms / 1000, kind, asset(p))


def compose(folder, out, start, end, video):
    path = folder / "effects.json"
    if not path.exists():
        return
    events = deque(
        (ms, p) for ms, p in pipeline.read(path) if start - 10000 <= ms < end
    )
    if not events:
        return
    W, H = video["width"], video["height"]
    scale = min(1, 960 / max(W, H))
    w, h = max(1, round(W * scale)), max(1, round(H * scale))
    scene = Track()
    layer = out / "effects.mkv"
    deadline = time.monotonic() + 300
    with av.open(str(layer), "w") as mux:
        stream = mux.add_stream("ffv1", rate=30)
        stream.width, stream.height, stream.pix_fmt = w, h, "bgra"
        clock = Fraction(1, 1000)
        stream.codec_context.time_base = clock
        stream.thread_count = 2
        ms = start
        while ms < end:
            if time.monotonic() > deadline:
                import subprocess

                raise subprocess.TimeoutExpired("effects", 300)
            while events and events[0][0] <= ms:
                scene.apply(*events.popleft())
            scene.canvas = Image.new("RGBA", (w, h))
            scene.last = None
            scene.paint((0, 0, w, h, (0, 0, w, h)), ms / 1000)
            frame = av.VideoFrame(w, h, "bgra")
            plane = frame.planes[0]
            plane.update(scene.canvas.tobytes("raw", "BGRA", plane.line_size))
            frame.pts = ms - start
            frame.time_base = clock
            mux.mux(stream.encode(frame))
            # Static intervals require no repeated frames.
            due = [end]
            if events:
                due.append(events[0][0])
            if scene.fx:
                due.extend([ms + 33, round(scene.fx[0] * 1000) + 2000])
            due.extend(round(t * 1000) + 10000 for t, _ in scene.lines.values())
            ms = max(ms + 1, min(due))
        mux.mux(stream.encode())
    return layer

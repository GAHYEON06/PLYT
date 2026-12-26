"""Timestamped WGC / WASAPI inputs, synchronized on the Windows QPC clock."""

import asyncio, audioop, ctypes, struct, subprocess, os, mmap, uuid
from collections import deque
from fractions import Fraction
from pathlib import Path
import av
from aiortc import MediaStreamTrack

BIN = Path(__file__).resolve().parent / "bin"
HIDDEN = subprocess.CREATE_NO_WINDOW
PROFILES = {
    "자동 · 최대 720p 30": (720, 30),
    "480p 30": (480, 30),
    "720p 30": (720, 30),
    "720p 60": (720, 60),
    "1080p 30": (1080, 30),
    "1080p 60 · 실험용": (1080, 60),
}
FREQ = ctypes.c_longlong()
ctypes.windll.kernel32.QueryPerformanceFrequency(ctypes.byref(FREQ))


def now():
    t = ctypes.c_longlong()
    ctypes.windll.kernel32.QueryPerformanceCounter(ctypes.byref(t))
    return t.value / FREQ.value


async def sources():
    p = await asyncio.create_subprocess_exec(
        BIN / "capture.exe", "list", stdout=-1, creationflags=HIDDEN
    )
    data, _ = await p.communicate()
    if p.returncode:
        raise RuntimeError("장치 목록을 불러올 수 없습니다.")
    return [
        line.split("\t", 2)
        for line in data.decode().splitlines()
        if line.count("\t") == 2
    ]


class Input:
    def __init__(self, mode, key):
        self.mode, self.key = mode, key
        self.frames = deque(maxlen=5 if mode in ("window", "monitor") else 150)
        self.ready = asyncio.Event()
        self.task = None
        self.volume = 0.7
        self.level = 0
        self.last = 0
        self.proc = None
        self.fps = 30

    async def read(self):
        env = os.environ.copy()
        shared = None
        env.pop("PLYT_FRAME_MAP", None)
        if self.mode in ("window", "monitor") and not env.get("PLYT_PIPE_ONLY"):
            env["PLYT_FRAME_MAP"] = "Local\\PLYT-" + uuid.uuid4().hex
            shared = mmap.mmap(-1, 4096 * 2160 * 4, tagname=env["PLYT_FRAME_MAP"])
        env.pop("PLYT_CAPTURE_60", None)
        if self.fps == 60:
            env["PLYT_CAPTURE_60"] = "1"
        self.proc = p = await asyncio.create_subprocess_exec(
            BIN / "capture.exe",
            self.mode,
            self.key,
            env=env,
            stdin=-1,
            stdout=-1,
            stderr=-1,
            creationflags=HIDDEN,
            limit=512 * 1024,
        )
        try:
            while True:
                t, w, h, n = struct.unpack("<QIII", await p.stdout.readexactly(20))
                if w and not n and shared is not None:
                    n = w * h * 4
                    if n > len(shared):
                        raise RuntimeError("Frame too large")
                    data = shared[:n]
                    p.stdin.write(b"1")
                    await p.stdin.drain()
                else:
                    if n > 256 * 1024**2 or (w and n != w * h * 4):
                        raise RuntimeError("Invalid capture packet")
                    data = await p.stdout.readexactly(n)
                t /= 1e7
                if n:
                    if not w:
                        self.level = audioop.rms(data, 2)
                        if abs(t - now()) > 2:
                            t = now() - n / 192000
                    self.frames.append((t, w, h, data))
                    self.last = now()
                self.ready.set()
        except asyncio.IncompleteReadError:
            err = (await p.stderr.read()).decode(errors="replace")
            raise RuntimeError(
                f"{self.mode} 입력 종료 {await p.wait()} {err}"
            ) from None
        finally:
            if p.returncode is None:
                p.kill()
            await p.communicate()
            if shared is not None:
                shared.close()

    def samples(self, start):
        block = bytearray(3840)
        for t, _, _, data in self.frames:
            offset = round((t - start) * 48000)
            if offset >= 960:
                break
            a, b = max(0, offset), min(960, offset + len(data) // 4)
            if b > a:
                block[4 * a : 4 * b] = data[4 * (a - offset) : 4 * (b - offset)]
        return audioop.mul(block, 2, self.volume)


class Timeline(MediaStreamTrack):
    def __init__(self, kind, inputs, origin):
        super().__init__()
        self.kind = kind
        self.inputs = inputs
        self.origin = origin
        self.rate = 30 if kind == "video" else 50
        self.index = 0
        self.previous = None
        self.height = 720
        self.bad = self.good = 0
        self.delivered = 0
        self.updated = 0

    def adapt(self, loss, rtt):
        if loss >= 0.05 or rtt > 0.25:
            self.bad += 1
            self.good = 0
        elif loss < 0.01 and rtt < 0.12:
            self.good += 1
            self.bad = 0
        else:
            self.good = self.bad = 0
        if self.bad >= 2 or self.good >= 5:
            self.height = 480 if self.bad >= 2 else 720
            self.previous = None
            self.good = self.bad = 0

    async def recv(self):
        self.index = max(self.index, int((now() - self.origin - 0.10) * self.rate))
        at = self.origin + self.index / self.rate
        await asyncio.sleep(max(0, at + 0.10 - now()))
        if self.kind == "video":
            frames = self.inputs[0].frames
            entry = next((x for x in reversed(frames) if x[0] <= at), frames[0])
            stamp, w, h, data = entry
            if self.previous != stamp:
                self.updated += 1
                self.previous = stamp
                f = av.VideoFrame(w, h, "bgra")
                plane = f.planes[0]
                if plane.line_size != 4 * w:
                    pad = bytes(plane.line_size - 4 * w)
                    data = b"".join(
                        data[i : i + 4 * w] + pad for i in range(0, len(data), 4 * w)
                    )
                plane.update(data)
                scale = min(1, (self.height * 16 / 9) / w, self.height / h)
                self.image = f.reformat(
                    width=max(2, int(w * scale / 2) * 2),
                    height=max(2, int(h * scale / 2) * 2),
                    format="yuv420p",
                )
            f = self.image
            f.pts = self.index * (90000 // self.rate)
            f.time_base = Fraction(1, 90000)
        else:
            data = bytes(3840)
            for source in self.inputs:
                data = audioop.add(data, source.samples(at), 2)
            f = av.AudioFrame(format="s16", layout="stereo", samples=960)
            f.planes[0].update(data)
            f.sample_rate = 48000
            f.pts = self.index * 960
            f.time_base = Fraction(1, 48000)
        self.index += 1
        self.delivered += 1
        return f


class Capture:
    def __init__(self, screen, *audio):
        self.inputs = [screen, *audio]
        self.tracks = []
        self.profile = next(iter(PROFILES))

    def check(self):
        for i in self.inputs:
            if i.task.done():
                i.task.result()

    async def start(self):
        if self.tracks:
            self.check()
            return
        height, fps = PROFILES[self.profile]
        self.inputs[0].fps = fps
        # The audio/video clock deliberately trails capture by 100 ms.
        # Retain enough frames for that interval plus scheduling jitter.
        if fps == 60:
            self.inputs[0].frames = deque(maxlen=9)
        for i in self.inputs:
            i.task = asyncio.create_task(i.read())
        try:
            for _ in range(240):
                self.check()
                if all(i.ready.is_set() for i in self.inputs):
                    break
                await asyncio.sleep(0.05)
            else:
                raise RuntimeError("캡처 시간 초과. 게임 창의 최소화를 해제해 주세요.")
            origin = now()
            self.tracks = [Timeline("video", self.inputs[:1], origin)]
            self.tracks[0].rate = fps
            self.tracks[0].height = height
            if len(self.inputs) > 1:
                self.tracks.append(Timeline("audio", self.inputs[1:], origin))
        except BaseException:
            await self.close()
            raise

    async def close(self):
        for t in self.tracks:
            t.stop()
        tasks = [i.task for i in self.inputs if i.task]
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

"""Captures only the bundled test game. No desktop or physical microphone."""

import asyncio, ctypes, subprocess, sys, math, audioop
from media import BIN, Capture, Input, sources, now
from contextlib import asynccontextmanager


@asynccontextmanager
async def game(profile=None):
    procs = []
    try:
        for hz in [880, 440]:
            procs.append(subprocess.Popen([BIN / "arcade.exe", str(hz)]))
        pid = str(procs[1].pid)
        for _ in range(50):
            windows = [
                x
                for x in await sources()
                if x[0] == "window"
                and x[1].endswith(":" + pid)
                and x[2] == "PLYT Capture Lab"
            ]
            if windows:
                break
            await asyncio.sleep(0.1)
        assert windows, "test game window missing"
        key = windows[0][1]
        capture = Capture(Input("window", key), Input("process", pid))
        if profile:
            capture.profile=profile
        await capture.start()
        try:
            yield capture, int(key.split(":")[0])
        finally:
            await capture.close()
    finally:
        for p in procs:
            if p.poll() is None:
                p.terminate()
            p.wait()


def tone(data, hz):
    import cmath

    samples = memoryview(data).cast("h")[::2]
    return abs(
        sum(
            x * cmath.exp(-2j * math.pi * hz * i / 48000) for i, x in enumerate(samples)
        )
    ) / len(samples)


async def main():
    async with game() as (c, hwnd):
        print("capture ready")
        v, a = c.tracks
        levels = []
        flashes = []
        tones = []
        last = False
        active = False

        async def video():
            nonlocal last
            for _ in range(100):
                f = await v.recv()
                white = (
                    bytes(f.planes[0])[
                        f.planes[0].line_size * (f.height // 2) + f.width // 2
                    ]
                    > 180
                )
                if white and not last:
                    flashes.append(f.time)
                last = white

        async def audio():
            nonlocal active
            for _ in range(165):
                f = await a.recv()
                data = bytes(f.planes[0])
                level = audioop.rms(data, 2)
                if level > 50 and not active:
                    tones.append(f.time)
                active = level > 50
                levels.append((level, data))

        await asyncio.gather(video(), audio())
        c.check()
        peak, data = max(levels)
        print(
            "PCM peak RMS",
            peak,
            "440 / 880",
            round(tone(data, 440)),
            round(tone(data, 880)),
            "flash",
            flashes,
            "tone",
            tones,
        )
        assert peak > 50 and tone(data, 440) > 4 * tone(data, 880)
        differences = [min(abs(t - x) for x in tones) for t in flashes if 0.3 < t < 3]
        assert differences and max(differences) < 0.2, differences
        print("PASS A/V pulse offsets", differences)
        original = c.inputs[0].frames[-1][1:3]
        for mode in ["fullscreen", "window"]:
            ctypes.windll.user32.PostMessageW(hwnd, 0x8001, 0, 0)
            for _ in range(80):
                await asyncio.sleep(0.05)
                c.check()
                size = c.inputs[0].frames[-1][1:3]
                if (size == original) == (mode == "window"):
                    break
            else:
                raise AssertionError("size did not change")
            await asyncio.sleep(0.2)
            f = await v.recv()
            assert f.width > f.height and f.width <= 1280 and f.height <= 720
            print("PASS", mode, size, f.width, f.height)
        # Two independently clocked sound sources use the same PCM path as the mic.
        from media import Timeline

        second = Input("process", "test")
        second.frames.append((1.0, 0, 0, bytes([0, 16, 0, 16]) * 960))
        first = Input("process", "test")
        first.frames.append((1.0, 0, 0, bytes([0, 8, 0, 8]) * 960))
        first.volume = 1
        second.volume = 0.5
        timeline = Timeline("audio", [first, second], 1.0)
        from unittest.mock import patch

        with patch("media.now", return_value=1.1):
            mixed = await timeline.recv()
            assert audioop.max(bytes(mixed.planes[0]), 2) == 4096
            second.volume = 0
            timeline.index = 0
            assert audioop.max(bytes((await timeline.recv()).planes[0]), 2) == 2048
        print("PASS individual gain and mute")


if __name__ == "__main__":
    asyncio.run(main())

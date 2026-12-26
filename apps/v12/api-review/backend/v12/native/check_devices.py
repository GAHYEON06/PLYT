"""Explicit opt-in, local-only Windows device checks. No recorder or network."""

import argparse, asyncio, audioop, subprocess
from media import BIN, Capture, Input, sources, now


async def probe(mode, screen, sound, mic):
    cap = Capture(screen, sound, mic)
    try:
        await cap.start()
        end = now() + 3
        peaks = [0, 0, 0]

        async def count(track):
            count = 0
            while now() < end:
                frame = await track.recv()
                count += 1
                if track.kind == "audio":
                    levels = [
                        sound.level,
                        mic.level,
                        audioop.rms(bytes(frame.planes[0]), 2),
                    ]
                    peaks[:] = map(max, peaks, levels)
                cap.check()
            return count

        counts = await asyncio.gather(*(count(t) for t in cap.tracks))
        print(
            mode,
            "video/audio frames",
            counts,
            "peak RMS playback/mic/mix",
            peaks,
            "mic packets",
            len(mic.frames),
            flush=True,
        )
        return min(counts) > 0 and min(peaks) > 0 and bool(mic.frames)
    finally:
        await cap.close()
        for item in cap.inputs:
            item.frames.clear()


async def main(full):
    game = subprocess.Popen([BIN / "arcade.exe", "440"])
    try:
        for _ in range(40):
            rows = await sources()
            window = next(
                (
                    k
                    for m, k, _ in rows
                    if m == "window" and k.endswith(":" + str(game.pid))
                ),
                None,
            )
            if window:
                break
            await asyncio.sleep(0.1)
        if not window:
            raise RuntimeError("Test window missing")
        mic = next((k for m, k, _ in rows if m == "mic"), None)
        if not mic:
            raise RuntimeError("Microphone unavailable")
        ok = await probe(
            "test window",
            Input("window", window),
            Input("process", str(game.pid)),
            Input("mic", mic),
        )
        if full:
            monitor = next(k for m, k, _ in rows if m == "monitor")
            ok = (
                await probe(
                    "monitor",
                    Input("monitor", monitor),
                    Input("system", "default"),
                    Input("mic", mic),
                )
                and ok
            )
        if not ok:
            raise RuntimeError("Silent or missing device")
    finally:
        if game.poll() is None:
            game.terminate()
        game.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--use-microphone", required=True, action="store_true")
    parser.add_argument("--monitor-and-system", action="store_true")
    asyncio.run(main(parser.parse_args().monitor_and_system))

"""Only the included test window is captured. Distinguish clock ticks from new WGC frames."""

import asyncio, ctypes, os, json, sys
from pathlib import Path
import psutil
from media import now, PROFILES
from test_native import game


async def measure(profile):
    async with game(profile) as (source, hwnd):
        video = source.tracks[0]
        w, h = source.inputs[0].frames[-1][1:3]
        # Keep 16:9 content and account for desktop DPI in the client process.
        width = 1920 if video.height == 1080 else 1280
        target = (width + 24, video.height + 14)
        ctypes.windll.user32.SetWindowPos(
            hwnd,
            0,
            10,
            10,
            round(640 * target[0] / w),
            round(360 * target[1] / h),
            0x14,
        )
        await asyncio.sleep(0.7)
        for _ in range(6):
            await video.recv()
        before = video.previous
        processes = [psutil.Process(), psutil.Process(source.inputs[0].proc.pid)]
        for process in processes:
            process.cpu_percent()
        start = now()
        unique = ticks = peak = 0
        duration = int(os.environ.get("PLYT_BENCH_SECONDS", "5"))
        assert 1 <= duration <= 1800
        window_start, window_count, samples = start, 0, []
        while now() - start < duration:
            frame = await video.recv()
            ticks += 1
            if before != video.previous:
                unique += 1
                window_count += 1
                before = video.previous
            elapsed = now() - window_start
            if elapsed >= 5:
                samples.append(round(window_count / elapsed, 1))
                window_start, window_count = now(), 0
            if ticks % 10 == 0:
                source.check()
                peak = max(peak, sum(p.memory_info().rss for p in processes))
        dt = now() - start
        result = dict(
            profile=profile,
            seconds=round(dt, 2),
            new_frames_per_second_5s=samples,
            size=[frame.width, frame.height],
            track_fps=round(ticks / dt, 1),
            new_capture_fps=round(unique / dt, 1),
            cpu_pct=round(
                sum(p.cpu_percent() for p in processes) / psutil.cpu_count(), 1
            ),
            peak_mib=round(peak / 2**20, 1),
        )
        assert unique > 0 and frame.height <= video.height
        return result


async def main():
    os.environ["PLYT_LAB_FAST"] = "1"
    rows = []
    for name in list(PROFILES)[2:]:
        if os.getenv("PLYT_BENCH_PROFILE") and name != os.environ["PLYT_BENCH_PROFILE"]:
            continue
        row = await measure(name)
        rows.append(row)
        print(row, flush=True)
        Path(sys.argv[1]).write_text(
            json.dumps(rows, indent=2, ensure_ascii=False), "utf8"
        )


if __name__ == "__main__":
    asyncio.run(main())

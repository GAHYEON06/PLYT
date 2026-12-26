"""Run paced H.264 trials without opening any user media."""

import ctypes as c, json, os, subprocess, time, sys
from pathlib import Path
import psutil
from encoders import CPU, HARDWARE, options, supported


class Value(c.Structure):
    _fields_ = [("status", c.c_uint32), ("number", c.c_double)]


class Entry(c.Structure):
    _fields_ = [("name", c.c_wchar_p), ("value", Value)]


class GPU:
    def __init__(self):
        self.lib = c.WinDLL("pdh")
        self.query, self.counter = c.c_void_p(), c.c_void_p()
        self.lib.PdhOpenQueryW(None, 0, c.byref(self.query))
        self.lib.PdhAddEnglishCounterW(
            self.query,
            r"\GPU Engine(*)\Utilization Percentage",
            0,
            c.byref(self.counter),
        )
        self.lib.PdhCollectQueryData(self.query)

    def sample(self, pid):
        n, size = c.c_uint32(), c.c_uint32()
        self.lib.PdhCollectQueryData(self.query)
        func = self.lib.PdhGetFormattedCounterArrayW
        func(self.counter, 0x200, c.byref(size), c.byref(n), None)
        if not size.value:
            return None
        buf = c.create_string_buffer(size.value)
        if func(self.counter, 0x200, c.byref(size), c.byref(n), buf):
            return None
        rows = c.cast(buf, c.POINTER(Entry))
        return max(
            (
                r.value.number
                for r in rows[: n.value]
                if r.name.startswith(f"pid_{pid}_") and r.value.status < 2
            ),
            default=None,
        )

    def close(self):
        self.lib.PdhCloseQuery(self.query)


def run(w, h, fps, codec):
    gpu = GPU()
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-progress",
        "pipe:1",
        "-re",
        "-f",
        "lavfi",
        "-i",
        f"testsrc2=s={w}x{h}:r={fps}",
        "-frames:v",
        str(fps * 5),
        *options(codec, h, fps),
        "-f",
        "null",
        "-",
    ]
    start = time.monotonic()
    p = psutil.Popen(cmd, stdout=-1, stderr=-1, text=True)
    peak = cpu = 0
    usage = []
    while p.poll() is None:
        if time.monotonic() - start > 30:
            p.kill()
            raise TimeoutError(codec)
        try:
            peak = max(peak, p.memory_info().rss)
            t = p.cpu_times()
            cpu = t.user + t.system
            val = gpu.sample(p.pid)
            if val is not None:
                usage.append(val)
        except psutil.NoSuchProcess:
            break
        time.sleep(0.4)
    gpu.close()
    out, err = p.communicate()
    if p.returncode:
        raise RuntimeError(err[:300])
    fields = dict(line.split("=", 1) for line in out.splitlines() if "=" in line)
    elapsed = time.monotonic() - start
    return dict(
        height=h,
        fps=fps,
        codec=codec,
        frames=int(fields["frame"]),
        drop=int(fields["drop_frames"]),
        wall=round(elapsed, 2),
        cpu_pct=round(100 * cpu / elapsed / psutil.cpu_count(), 2),
        peak_mib=round(peak / 2**20, 1),
        gpu_busiest_engine_peak_pct=round(max(usage), 1) if usage else None,
    )


if __name__ == "__main__":
    machine = json.loads(
        subprocess.check_output(
            [
                "powershell.exe",
                "-NoProfile",
                "-Command",
                "@{cpu=(Get-CimInstance Win32_Processor).Name;gpu=@((Get-CimInstance Win32_VideoController).Name)}|ConvertTo-Json -Compress",
            ]
        )
    )
    machine.update(
        ram_gib=round(psutil.virtual_memory().total / 2**30, 2),
        threads=psutil.cpu_count(),
    )
    found = [e for e in HARDWARE if supported(e, 1280, 720, 30)]
    results = dict(machine=machine, hardware=found, trials=[])
    print(machine, found)
    for w, h in [(1280, 720), (1920, 1080)]:
        for fps in (30, 60):
            for codec in [CPU, *found]:
                row = run(w, h, fps, codec)
                print(row, flush=True)
                results["trials"].append(row)
                Path(
                    sys.argv[1] if len(sys.argv) > 1 else "plyt-benchmark.json"
                ).write_text(json.dumps(results, indent=2, ensure_ascii=False), "utf8")

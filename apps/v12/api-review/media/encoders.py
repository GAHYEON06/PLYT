"""FFmpeg H.264 encoder selection using a real encode before live input is consumed."""

import os, subprocess, sys
from functools import lru_cache

HARDWARE = ("h264_qsv", "h264_nvenc", "h264_amf")
CPU = "libx264"


def options(codec, height, fps):
    bitrate = (4000 if height <= 720 else 7000) * (1.5 if fps > 30 else 1)
    opts = {
        CPU: ["-preset", "veryfast", "-threads", "2", "-sc_threshold", "0"],
        "h264_qsv": ["-preset", "veryfast", "-async_depth", "2", "-look_ahead", "0"],
        "h264_nvenc": ["-preset", "p3", "-tune", "ll", "-rc-lookahead", "0"],
        "h264_amf": ["-quality", "speed", "-usage", "lowlatency"],
    }
    return [
        "-c:v",
        codec,
        *opts[codec],
        "-pix_fmt",
        "yuv420p" if codec == CPU else "nv12",
        "-b:v",
        f"{int(bitrate)}k",
        "-bf",
        "0",
        "-g",
        str(fps * 2),
    ]


@lru_cache(maxsize=32)
def supported(codec, w, h, fps):
    try:
        return (
            subprocess.run(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-v",
                    "error",
                    "-f",
                    "lavfi",
                    "-i",
                    f"color=size={w}x{h}:rate={fps}",
                    "-frames:v",
                    "4",
                    *options(codec, h, fps),
                    "-f",
                    "null",
                    "-",
                ],
                capture_output=True,
                timeout=6,
            ).returncode
            == 0
        )
    except (OSError, subprocess.TimeoutExpired):
        return False


def select(w, h, fps):
    preferred = os.getenv("PLYT_ENCODER", "auto" if sys.platform == "win32" else CPU)
    if preferred == "auto" and h <= 720 and fps <= 30:
        return CPU
    candidates = HARDWARE if preferred == "auto" else (preferred,)
    for codec in candidates:
        if codec in HARDWARE and supported(codec, w, h, fps):
            return codec
    return CPU

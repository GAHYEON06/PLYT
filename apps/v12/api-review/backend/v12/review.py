"""Operator-only approval after manual review of a .pending file."""

from pathlib import Path
import argparse, os, uuid, subprocess

root = Path(os.getenv("PLYT_DATA", Path.home() / ".plyt-v12")).resolve()
cli = argparse.ArgumentParser()
cli.add_argument("assetId", type=uuid.UUID)
cli.add_argument("decision", choices=["approve", "reject"])
args = cli.parse_args()
asset = str(args.assetId)
source = root / (asset + ".pending")
if not source.is_file():
    raise SystemExit("No pending image")
if args.decision == "approve":
    tmp = root / (asset + ".review.png")
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-loglevel",
            "error",
            "-y",
            "-protocol_whitelist",
            "file",
            "-i",
            str(source),
            "-frames:v",
            "1",
            "-map_metadata",
            "-1",
            str(tmp),
        ],
        check=True,
        timeout=20,
    )
    tmp.replace(root / (asset + ".png"))
else:
    (root / (asset + ".rejected")).touch()
source.unlink()

"""Cross-platform local FFmpeg worker. Use a separate private directory per broadcast."""
import argparse
import csv
import sys
if sys.platform == "win32":
    import msvcrt
else:
    import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import uuid
from contextlib import contextmanager

WINDOW = 120000
FF = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-xerror"]


def read_published(path):
    # On Windows a reader can hit a transient sharing violation during replace.
    for attempt in range(10):
        try:
            return path.read_bytes()
        except PermissionError:
            if sys.platform != "win32" or attempt == 9:
                raise
            time.sleep(.01)


def read(path):
    return json.loads(read_published(path))


def atomic(path, value):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(value if isinstance(value, str) else json.dumps(value))
    for attempt in range(10):
        try:
            tmp.replace(path)
            break
        except PermissionError:
            if attempt == 9:
                raise
            time.sleep(.01)


def ident(value):
    return str(uuid.UUID(str(value)))


@contextmanager
def lock(root, name=".lock", nonblocking=False):
    if sys.platform == "win32" and root.parent.name == "edits":
        # Windows cannot delete directories containing open lock files.
        name = ".edit-%02x" % (uuid.UUID(root.name).int % 256)
        root = root.parent
    with (root / name).open("a") as f:
        if sys.platform == "win32":
            f.seek(0)
            try:
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK if nonblocking else msvcrt.LK_LOCK, 1)
            except OSError as exc:
                raise BlockingIOError() from exc
            try:
                yield
            finally:
                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
            return
        fcntl.flock(f, fcntl.LOCK_EX | (fcntl.LOCK_NB if nonblocking else 0))
        yield


def playlist(folder, rows, closed):
    lines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:2",
             f"#EXT-X-MEDIA-SEQUENCE:{int(Path(rows[0][0]).stem)}"]
    for name, start, end in rows:
        lines.extend([f"#EXTINF:{(end-start)/1000:.3f},", name])
    if closed:
        lines.append("#EXT-X-ENDLIST")
    atomic(folder / "index.m3u8", "\n".join(lines) + "\n")


def cleanup(root):
    # Caller holds root lock. An active extraction owns the edit lock.
    for path in (root / "edits").glob("*/edit.json"):
        if read(path)["expiresAt"] <= time.time():
            try:
                with lock(path.parent, nonblocking=True):
                    shutil.rmtree(path.parent)
            except BlockingIOError:
                continue


def record(root, source, realtime=False, on_segment=None):
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    live = root / "live"
    with lock(root, ".recording", True):
        live.mkdir()  # refuse to overwrite another broadcast
        (root / "edits").mkdir()
        (root / "clips").mkdir()
        src = "pipe:0" if source == "-" else str(Path(source).resolve(strict=True))
        args = FF + (["-re"] if realtime else []) + [
            "-protocol_whitelist", "file,pipe", *([] if source != "-" else ["-analyzeduration", "500000", "-probesize", "500000"]), "-i", src,
            "-map", "0:v:0", "-map", "0:a:0?", "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
            "-threads", "2", "-bf", "0", "-g", "60", "-sc_threshold", "0",
            "-af", "aresample=async=1:first_pts=0", "-c:a", "aac", "-ar", "48000", "-b:a", "128k", "-avoid_negative_ts", "disabled",
            "-f", "segment", "-segment_time", "2", "-segment_format", "mpegts", "-segment_format_options", "mpegts_flags=+initial_discontinuity",
            "-segment_list_type", "csv", "-segment_list", "pipe:1", "%08d.ts"]
        rows = []
        proc = subprocess.Popen(args, cwd=live, stdout=subprocess.PIPE, text=True)
        try:
            for name, a, b in csv.reader(proc.stdout):
                start, end = round(float(a)*1000), round(float(b)*1000)
                if end <= start or (rows and start != rows[-1][2]):
                    raise ValueError("Non-contiguous recording")
                rows.append([name, start, end])
                with lock(root):
                    expired = []
                    while rows[0][2] <= end - WINDOW:
                        expired.append(rows.pop(0))
                    playlist(live, rows, False)
                    atomic(live / "segments.json", rows)
                    for old, _, _ in expired:
                        (live / old).unlink(missing_ok=True)
                    cleanup(root)
                if on_segment:
                    on_segment(end)
            if proc.wait() or not rows:
                raise RuntimeError("FFmpeg recording failed")
            playlist(live, rows, True)
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            proc.stdout.close()
            # Remove only unfinished files of this new recording.
            keep = {row[0] for row in rows}
            for path in live.glob("*.ts"):
                if path.name not in keep:
                    path.unlink()
        return status(root)


def status(root):
    with lock(root):
        cleanup(root)
        rows = read(root / "live/segments.json")
        return dict(earliestMs=max(rows[0][1], rows[-1][2]-WINDOW), latestMs=rows[-1][2],
                    gaps=[[a,b] for n,a,b in rows if not (root/"live"/n).is_file()],
                    manifest="live/index.m3u8")


def begin(root, ttl=300):
    if not 1 <= ttl <= 3600:
        raise ValueError("Invalid edit lifetime")
    with lock(root):
        cleanup(root)
        rows = read(root / "live/segments.json")
        folder = root / "edits" / str(uuid.uuid4())
        folder.mkdir()
        try:
            for name, _, _ in rows:
                os.link(root / "live" / name, folder / name)
            playlist(folder, rows, True)
            meta = dict(editId=folder.name, anchorMs=rows[-1][2], windowMs=WINDOW,
                        expiresAt=time.time()+ttl)
            atomic(folder / "edit.json", dict(meta, segments=rows))
            return meta
        except Exception:
            shutil.rmtree(folder)
            raise


def cancel(root, edit):
    with lock(root):
        folder = root / "edits" / ident(edit)
        with lock(folder, nonblocking=True):
            shutil.rmtree(folder)


def probe(path):
    return json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
        "stream=codec_type,codec_name,width,height,duration,start_time:format=duration",
        "-of", "json", str(path)], timeout=30))["streams"]


def extract(root, edit, request, start, end):
    edit, request = ident(edit), ident(request)
    folder = root / "edits" / edit
    cid = str(uuid.uuid5(uuid.UUID(edit), request))
    target = root / "clips" / cid
    with lock(root, ".extract"):
        if target.exists():
            result = read(target / "clip.json")
            if (start,end) != (result["startMs"],result["endMs"]):
                raise ValueError("Conflicting request ID")
            return result
        with lock(folder):
            meta = read(folder / "edit.json")
            if time.time() >= meta["expiresAt"]:
                raise ValueError("Edit expired")
            rows = meta["segments"]
            if not max(rows[0][1],meta["anchorMs"]-WINDOW) <= start < end <= meta["anchorMs"]:
                raise ValueError("Outside edit window")
            selected = [r for r in rows if r[1] < end and r[2] > start]
            if any(not (folder/r[0]).is_file() for r in selected) or any(
                    x[2] != y[1] for x,y in zip(selected,selected[1:])):
                raise ValueError("Missing recording segment")
            with tempfile.TemporaryDirectory(dir=root/"clips") as tmp:
                out = Path(tmp).resolve()
                result = render(folder, selected, out, start, end)
                result.update(clipId=cid, editId=edit, clientRequestId=request,
                              state="ready", startMs=start, endMs=end)
                atomic(out/"clip.json",result)
                out.rename(target)
            return result


def render(folder, rows, out, start, end):
    offset = (start - rows[0][1])/1000
    duration = (end-start)/1000
    playlist(out, rows, True)
    source = out / "index.m3u8"
    for name, _, _ in rows:
        os.link(folder / name, out / name)
    streams = probe(folder / rows[0][0])
    video = next(s for s in streams if s["codec_type"] == "video")
    offset += float(video["start_time"]) - min(float(s["start_time"]) for s in streams)
    mp4, jpg = out / "clip.mp4", out / "thumbnail.jpg"
    subprocess.run(FF + ["-i",source,"-ss",str(offset),"-t",str(duration),
        "-map","0:v:0","-map","0:a:0?","-c:v","libx264","-threads","2","-preset","veryfast",
        "-pix_fmt","yuv420p","-af","asetpts=N/SR/TB+STARTPTS","-c:a","aac","-movflags","+faststart",str(mp4)],
        cwd=folder, check=True, timeout=600)
    source.unlink()
    for name, _, _ in rows:
        (out / name).unlink()
    info = probe(mp4)
    v = next(s for s in info if s["codec_type"]=="video")
    if abs(float(v["duration"])-duration) > 0.08:
        raise ValueError("Unexpected video duration")
    if any(s["codec_type"]=="audio" for s in streams):
        a = next(s for s in info if s["codec_type"]=="audio")
        if abs(float(a["duration"])-duration)>0.15:
            raise ValueError("Unexpected audio duration")
    subprocess.run(FF + ["-ss",str(max(0,duration/2-.02)),"-i",str(mp4),
        "-frames:v","1","-vf","scale=480:-2","-q:v","3",str(jpg)],check=True,timeout=60)
    if probe(jpg)[0]["width"] != 480:
        raise ValueError("Invalid thumbnail")
    return dict(video="clip.mp4", thumbnail="thumbnail.jpg", durationMs=round(float(v["duration"])*1000))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("root",type=Path)
    sub = parser.add_subparsers(dest="cmd",required=True)
    rec = sub.add_parser("record")
    rec.add_argument("source")
    rec.add_argument("--realtime",action="store_true")
    sub.add_parser("status")
    sub.add_parser("begin").add_argument("--ttl",type=int,default=300)
    sub.add_parser("cancel").add_argument("edit")
    cut = sub.add_parser("extract")
    for key in ("edit","request","start","end"):
        cut.add_argument(key,type=int if key in ("start","end") else ident)
    args = vars(parser.parse_args())
    print(json.dumps(globals()[args.pop("cmd")](**args)))

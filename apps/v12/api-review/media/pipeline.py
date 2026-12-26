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
import encoders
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


def manifest(rows, closed=False, folder=None):
    lines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:2",
             f"#EXT-X-MEDIA-SEQUENCE:{int(Path(rows[0][0]).stem)}"]
    for name, start, end in rows:
        if folder is not None and not (folder / name).is_file():
            lines.append("#EXT-X-GAP")
        lines.extend([f"#EXTINF:{(end-start)/1000:.3f},", name])
    if closed:
        lines.append("#EXT-X-ENDLIST")
    return "\n".join(lines) + "\n"


def playlist(folder, rows, closed):
    atomic(folder / "index.m3u8", manifest(rows, closed))


def cleanup(root):
    # Caller holds root lock. An active extraction owns the edit lock.
    for path in (root / "edits").glob("*/edit.json"):
        try:
            meta = read(path)
        except (ValueError, OSError):
            continue
        if not meta.get("pendingJob") and meta["expiresAt"] <= time.time():
            try:
                with lock(path.parent, nonblocking=True):
                    shutil.rmtree(path.parent)
            except (BlockingIOError, PermissionError, FileNotFoundError):
                continue


def record(root, source, realtime=False, on_segment=None):
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    live = root / "live"
    with lock(root, ".recording", True):
        live.mkdir()  # refuse to overwrite another broadcast
        (root / "edits").mkdir(exist_ok=True)
        (root / "clips").mkdir(exist_ok=True)
        src = "pipe:0" if source == "-" else str(Path(source).resolve(strict=True))
        fps=60 if os.getenv("PLYT_RECORD_FPS")=="60" else 30
        if source=="-":
            size=tuple(map(int,os.getenv("PLYT_RECORD_SIZE","1280x720").split("x")))
        else:
            track=next(t for t in probe(src) if t["codec_type"]=="video")
            size=(track["width"],track["height"])
        codec=encoders.select(*size,fps)
        atomic(live / "encoder.json",dict(codec=codec,fps=fps))
        args = FF + (["-re"] if realtime else []) + [
            "-protocol_whitelist", "file,pipe", *([] if source != "-" else ["-analyzeduration", "500000", "-probesize", "500000"]), "-i", src,
            "-map", "0:v:0", "-map", "0:a:0?", "-vf", f"fps={fps},scale=trunc(iw/2)*2:trunc(ih/2)*2",
            *encoders.options(codec,size[1],fps),
            "-af", "aresample=async=1:first_pts=0", "-c:a", "aac", "-ar", "48000", "-b:a", "128k", "-avoid_negative_ts", "disabled",
            "-f", "segment", "-segment_time", "2", "-segment_format", "mpegts", "-segment_format_options", "mpegts_flags=+initial_discontinuity",
            "-segment_list_type", "csv", "-segment_list", "pipe:1", "%08d.ts"]
        rows = []
        retired = set()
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
                    retired.update(old for old, _, _ in expired)
                    for old in tuple(retired):
                        try:
                            (live / old).unlink(missing_ok=True)
                            retired.remove(old)
                        except PermissionError:
                            # A Windows reader may still own the file. Retry next segment.
                            pass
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
                    try:
                        path.unlink(missing_ok=True)
                    except PermissionError:
                        # Locked readers are cleaned up by the host on finish.
                        if sys.platform != "win32":
                            raise
        return status(root)


def status(root):
    with lock(root):
        cleanup(root)
        rows = read(root / "live/segments.json")
        return dict(earliestMs=max(rows[0][1], rows[-1][2]-WINDOW), latestMs=rows[-1][2],
                    gaps=[[a,b] for n,a,b in rows if not (root/"live"/n).is_file()],
                    manifest="live/index.m3u8")


def link_segment(source, dest):
    try:
        os.link(source, dest)
    except (PermissionError, NotImplementedError):
        shutil.copyfile(source, dest)
    except OSError as exc:
        if getattr(exc, "winerror", None) not in (1, 50, 1314):
            raise
        shutil.copyfile(source, dest)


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
                link_segment(root / "live" / name, folder / name)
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
        "stream=codec_type,codec_name,width,height,duration,start_time,r_frame_rate:format=duration",
        "-of", "json", str(path)], timeout=30))["streams"]


def extract(root, edit, request, start, end, compositor=None):
    edit, request = ident(edit), ident(request)
    folder = root / "edits" / edit
    cid = str(uuid.uuid5(uuid.UUID(edit), request))
    target = root / "clips" / cid
    with lock(root, ".extract"):
        if target.exists():
            result = read(target / "clip.json")
            if (start,end) != (result["startMs"],result["endMs"]):
                raise ValueError("Conflicting request ID")
            if all((target/name).is_file() and (target/name).stat().st_size for name in ("clip.mp4","thumbnail.jpg")):
                return result
            raise ValueError("Incomplete output")
        with lock(folder):
            meta = read(folder / "edit.json")
            if meta.get("pendingJob") != request and time.time() >= meta["expiresAt"]:
                raise ValueError("Edit expired")
            rows = meta["segments"]
            if not max(rows[0][1],meta["anchorMs"]-WINDOW) <= start < end <= meta["anchorMs"]:
                raise ValueError("Outside edit window")
            selected = [r for r in rows if r[1] < end and r[2] > start]
            if not selected or selected[0][1]>start or selected[-1][2]<end:
                raise ValueError("Incomplete recording")
            if any(not (folder/r[0]).is_file() for r in selected):
                raise FileNotFoundError("Missing recording segment")
            if any(
                    x[2] != y[1] for x,y in zip(selected,selected[1:])):
                raise ValueError("Missing recording segment")
            size=sum((folder/name).stat().st_size for name,_,_ in selected)
            if shutil.disk_usage(root).free < 256*1024**2 + size*2:
                raise OSError(28, "Insufficient disk space")
            with tempfile.TemporaryDirectory(prefix="encoding-",dir=root/"clips") as tmp:
                out = Path(tmp).resolve()
                result = render(folder, selected, out, start, end, compositor)
                result.update(clipId=cid, editId=edit, clientRequestId=request,
                              state="ready", startMs=start, endMs=end)
                atomic(out/"clip.json",result)
                out.rename(target)
            return result


def render(folder, rows, out, start, end, compositor=None):
    offset = (start - rows[0][1])/1000
    duration = (end-start)/1000
    playlist(out, rows, True)
    source = out / "index.m3u8"
    for name, _, _ in rows:
        link_segment(folder / name, out / name)
    streams = probe(folder / rows[0][0])
    video = next(s for s in streams if s["codec_type"] == "video")
    offset += float(video["start_time"]) - min(float(s["start_time"]) for s in streams)
    mp4, jpg = out / "clip.mp4", out / "thumbnail.jpg"
    fps=60 if video.get("r_frame_rate")=="60/1" else 30
    codec=encoders.select(video["width"],video["height"],fps)
    layer = compositor(folder,out,start,end,video) if compositor else None
    extra, mapped = [], "0:v:0"
    if layer:
        extra = ["-itsoffset",str(offset),"-i",layer.name,"-filter_complex",
                 f"[1:v]scale={video['width']}:{video['height']}:flags=bilinear[fx];[0:v][fx]overlay=eof_action=repeat[v]"]
        mapped = "[v]"
    for candidate in dict.fromkeys([codec,encoders.CPU]):
        try:
            subprocess.run(FF + ["-y","-i",source.name,*extra,"-ss",str(offset),"-t",str(duration),
                "-map",mapped,"-map","0:a:0?",*encoders.options(candidate,video["height"],fps),
                "-af","asetpts=N/SR/TB+STARTPTS","-c:a","aac","-movflags","+faststart",str(mp4)],
                cwd=out, check=True, timeout=600)
            break
        except subprocess.CalledProcessError:
            if candidate==encoders.CPU: raise
    if layer: layer.unlink()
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
    return dict(video="clip.mp4", thumbnail="thumbnail.jpg", effectsApplied=bool(layer), durationMs=round(float(v["duration"])*1000))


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

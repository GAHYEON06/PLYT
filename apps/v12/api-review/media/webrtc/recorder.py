"""Bounded, off-event-loop NUT bridge into the existing FFmpeg worker."""
import asyncio
import logging
import os
from fractions import Fraction
import queue
import subprocess
import sys
from pathlib import Path

import av
from aiortc.mediastreams import MediaStreamError

PIPELINE = Path(__file__).resolve().parents[1] / "pipeline.py"


class Recorder:
    def __init__(self, root, tracks, fps=30):
        self.fps = fps
        self.video_ms = None
        self.video_origin = None
        self.root = root
        # Windows may take several seconds to start the FFmpeg subprocess.
        self.frames = queue.Queue(maxsize=24)
        self.state = "starting"
        self.closed = False
        self.tasks = [asyncio.create_task(self.consume(t)) for t in tracks]
        self.worker = asyncio.create_task(asyncio.to_thread(self.write, len(tracks)))

    async def consume(self, track):
        try:
            while not self.closed and self.state != "failed":
                frame = await track.recv()
                if track.kind == "video" and frame.pts is not None:
                    if self.video_origin is None:
                        self.video_origin = frame.pts
                    self.video_ms = round((frame.pts-self.video_origin)*frame.time_base*1000)
                if sys.platform == "win32":
                    # Relay subscriptions are unbuffered. While the encoder is busy,
                    # the relay retains only the newest frame of each track.
                    while self.frames.full():
                        if self.closed or self.state == "failed":
                            return
                        await asyncio.sleep(.01)
                self.frames.put_nowait((track.kind, frame))
        except MediaStreamError:
            pass
        except Exception:
            logging.exception("Recording input failed")
            self.state = "failed"
        finally:
            track.stop()

    def write(self, count):
        try:
            first, pending = {}, []
            while len(first) < count:
                try:
                    kind, frame = self.frames.get(timeout=.25)
                except queue.Empty:
                    if self.closed or self.state == "failed":
                        raise RuntimeError("Expected track never arrived")
                    continue
                pending.append((kind, frame))
                first.setdefault(kind, frame)
                if len(pending) > 100 or sum(x[0]=="video" for x in pending)>24:
                    raise RuntimeError("Track startup timeout")
            self.mux(first, pending)
            if self.state != "failed":
                self.state = "finished"
        except Exception:
            logging.exception("Recording failed")
            self.state = "failed"

    def mux(self, first, pending):
        fps=self.fps
        size=f"{first['video'].width}x{first['video'].height}"
        proc = subprocess.Popen([sys.executable, str(PIPELINE), str(self.root), "record", "-"],
                                env=dict(os.environ,PLYT_RECORD_SIZE=size,PLYT_RECORD_FPS=str(fps)),
                                stdin=subprocess.PIPE, stdout=subprocess.DEVNULL)
        try:
            with av.open(proc.stdin, mode="w", format="nut") as output:
                video = output.add_stream("rawvideo", rate=fps)
                video.width = first["video"].width // 2 * 2
                video.height = first["video"].height // 2 * 2
                video.pix_fmt = "yuv420p"
                if "audio" in first:
                    audio = output.add_stream("pcm_s16le", rate=48000)
                    audio.layout = "stereo"
                # Map the two RTP clocks to their own first decoded timestamp.
                origin = {k: f.pts for k, f in first.items()}
                last = -1
                self.state = "recording"
                while self.state != "failed":
                    if pending:
                        kind, frame = pending.pop(0)
                    else:
                        try:
                            kind, frame = self.frames.get(timeout=.1)
                        except queue.Empty:
                            if self.closed:
                                break
                            continue
                    if kind == "video":
                        tick = round((frame.pts-origin[kind])*frame.time_base*fps)
                        if tick <= last:
                            continue
                        last = tick
                        src = frame.reformat(width=video.width, height=video.height, format="yuv420p")
                        # The relay also feeds viewers. Never mutate the shared frame.
                        copy = av.VideoFrame(video.width, video.height, "yuv420p")
                        for a, b in zip(src.planes, copy.planes):
                            if a.line_size == b.line_size:
                                b.update(memoryview(a)[:b.buffer_size])
                            else:
                                data = memoryview(a)
                                dest = memoryview(b)
                                for y in range(b.height):
                                    dest[y*b.line_size:y*b.line_size+b.width] = data[y*a.line_size:y*a.line_size+b.width]
                        copy.pts = tick
                        copy.time_base = Fraction(1, fps)
                        stream = video
                    else:
                        copy = av.AudioFrame(format=frame.format.name, layout=frame.layout.name, samples=frame.samples)
                        copy.sample_rate = frame.sample_rate
                        for a, b in zip(frame.planes, copy.planes):
                            b.update(bytes(a)[:b.buffer_size])
                        copy.pts = frame.pts-origin[kind]
                        copy.time_base = frame.time_base
                        stream = audio
                    for packet in stream.encode(copy):
                        output.mux(packet)
                for stream in output.streams:
                    for packet in stream.encode(None):
                        output.mux(packet)
        finally:
            try:
                proc.stdin.close()
            except BrokenPipeError:
                pass
            try:
                proc.wait(timeout=20)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
            if proc.returncode:
                raise RuntimeError("FFmpeg pipeline exited unsuccessfully")

    async def stop(self):
        for task in self.tasks:
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        self.closed = True
        await self.worker

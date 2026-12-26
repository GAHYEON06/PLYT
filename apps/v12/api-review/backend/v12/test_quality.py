"""Isolated regression checks for quality selection and shared viewer track."""

import asyncio, os, sys, tempfile
from pathlib import Path
from unittest.mock import patch
import av
from fractions import Fraction


async def test():
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["PLYT_DATA"] = tmp
        from plyt import rtc, database
        import encoders

        sys.path.insert(0, str(Path(__file__).parent / "native"))
        from media import Timeline

        v = Timeline("video", [], 0)
        for _ in range(2):
            v.adapt(0.08, 0.1)
        assert v.height == 480
        for _ in range(4):
            v.adapt(0, 0.04)
        assert v.height == 480
        v.adapt(0, 0.04)
        assert v.height == 720
        with patch.dict(os.environ, PLYT_ENCODER="auto"), patch.object(
            encoders, "supported", return_value=False
        ):
            assert encoders.select(1920, 1080, 60) == "libx264"

        class Frames:
            pts = 0

            async def recv(self):
                f = av.VideoFrame(1920, 1080, "yuv420p")
                f.pts = self.pts
                f.time_base = Fraction(1, 60)
                self.pts += 1
                return f

            def stop(self):
                pass

        track = rtc.ViewerVideo("lab", Frames())
        for count, height in [(1, 1080), (2, 720), (3, 540), (4, 540), (1, 1080)]:
            with patch.object(rtc, "viewers", return_value=set(range(count))):
                frame = await track.recv()
                assert frame.height == height, (count, frame.height)
        database.db.close()
        print("PASS adaptation, software fallback, relay scaling for 1/2/3/4/1 viewers")


if __name__ == "__main__":
    asyncio.run(test())

import subprocess
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch
import pipeline as p


class PipelineTest(unittest.TestCase):
    def test_silent_and_partial(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)/"silent"
            source = Path(d)/"silent.mp4"
            subprocess.run(p.FF+["-f","lavfi","-i","testsrc2=s=160x90:r=30:d=4.5",
                                 "-c:v","libx264",str(source)], check=True)
            p.record(root,source)
            self.assertEqual(p.status(root)["latestMs"],4500)
            edit=p.begin(root)["editId"]
            clip=p.extract(root,edit,uuid.uuid4(),500,4500)
            self.assertEqual(len(p.probe(root/"clips"/clip["clipId"]/"clip.mp4")),1)
            with self.assertRaises(FileExistsError):
                p.record(root,source)
            (root/"live/00000001.ts").unlink()
            self.assertEqual(p.status(root)["gaps"],[[2000,4000]])
            manifest = p.manifest(p.read(root/"live/segments.json"), folder=root/"live")
            self.assertIn("#EXT-X-GAP\n#EXTINF:2.000,\n00000001.ts", manifest)
            self.assertNotIn("#EXT-X-ENDLIST", manifest)
            with self.assertRaises(FileNotFoundError):
                p.begin(root)

    def test_live(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)/"broadcast"
            source = Path(d)/"test.mp4"
            # The chosen interval is red, with a white flash and tone every second.
            subprocess.run(p.FF + ["-f","lavfi","-i",
                "color=blue:s=160x90:r=10:d=302,drawbox=color=red:t=fill:enable='between(t,145,164.99)',drawbox=color=white:t=fill:enable='lt(mod(t,1),0.1)'",
                "-f","lavfi","-i","aevalsrc=0.5*sin(2*PI*440*t)*lt(mod(t\\,1)\\,0.1):s=48000:d=302",
                "-c:v","libx264","-preset","ultrafast","-threads","2","-c:a","aac",str(source)],check=True)

            def observe(t):
                if t in (120000,122000,180000,302000):
                    current=p.status(root)
                    self.assertEqual(current["earliestMs"],t-120000)
                    self.assertEqual(current["latestMs"],t)
                    self.assertEqual(len(p.read(root/"live/segments.json")),60)
                if t==180000:
                    self.edit=p.begin(root)["editId"]

            current=p.record(root,source,on_segment=observe)
            self.assertEqual(current["latestMs"],302000)
            self.assertEqual(current["gaps"],[])
            live=root/"live"
            self.assertEqual(len(list(live.glob("*.ts"))),60)
            self.assertFalse((live/"00000072.ts").exists())
            self.assertEqual((live/"index.m3u8").read_text().count("#EXTINF"),60)
            self.assertAlmostEqual(float(subprocess.check_output(["ffprobe","-v","error",
                "-show_entries","format=duration","-of","csv=p=0",str(live/"index.m3u8")])),120,places=2)
            request=uuid.uuid4()
            def save(a,b,key=request):
                return p.extract(root,self.edit,key,a,b)
            for pair in [(59999,65000),(170000,180001),(160000,145000),(145000,145000)]:
                with self.assertRaises(ValueError):
                    save(*pair)
            result=save(145000,165000)
            self.assertEqual(result,save(145000,165000))
            self.assertEqual(len(list((root/"clips").iterdir())),1)
            with self.assertRaises(ValueError):
                save(145000,160000)
            clip=root/"clips"/result["clipId"]
            mp4=clip/"clip.mp4"
            v,a=p.probe(mp4)
            self.assertEqual((v["codec_name"],a["codec_name"]),("h264","aac"))
            self.assertAlmostEqual(float(v["duration"]),20,delta=.05)
            self.assertAlmostEqual(float(v["duration"]),float(a["duration"]),delta=.08)
            self.assertAlmostEqual(float(v["start_time"]),float(a["start_time"]),delta=.05)
            def decode(path,flags):
                return subprocess.check_output(p.FF+["-i",str(path)]+flags+["pipe:1"])
            pixels=decode(mp4,["-an","-vf","scale=1:1","-pix_fmt","rgb24","-f","rawvideo"])
            sound=decode(mp4,["-vn","-ar","8000","-ac","1","-f","u8"])
            self.assertEqual(len(pixels),600*3)
            for sec in range(20):
                i=sec*90
                self.assertGreater(pixels[i+1],190)
                self.assertGreater(pixels[i+45],180)
                self.assertLess(pixels[i+47],60)
                self.assertGreater(max(sound[sec*8000:sec*8000+800]),150)
                self.assertLess(max(sound[sec*8000+3000:sec*8000+5000]),140)
            thumb=clip/"thumbnail.jpg"
            self.assertEqual(p.probe(thumb)[0]["codec_name"],"mjpeg")
            self.assertEqual(len(decode(thumb,["-vf","scale=1:1","-pix_fmt","rgb24","-f","rawvideo"])),3)
            full=save(60000,180000,uuid.uuid4())
            self.assertAlmostEqual(full["durationMs"],120000,delta=80)
            short=save(179000,180000,uuid.uuid4())
            self.assertAlmostEqual(short["durationMs"],1000,delta=80)
            save(60000,62000,uuid.uuid4())
            save(155233,159733,uuid.uuid4())
            (root/"edits"/self.edit/"00000072.ts").unlink()
            with self.assertRaises(FileNotFoundError):
                save(145000,165000,uuid.uuid4())
            p.cancel(root,self.edit)
            self.assertTrue(mp4.exists())
            exp=p.begin(root,ttl=1)["editId"]
            with patch("pipeline.time.time",return_value=9999999999):
                with self.assertRaises(ValueError):
                    p.extract(root,exp,uuid.uuid4(),200000,202000)
                p.status(root)
            self.assertFalse((root/"edits"/exp).exists())
            print("PASS: 302s recording, 120s HLS, protected edit, MP4, audio sync, JPEG, retries and expiry")


if __name__=="__main__":
    unittest.main()

"""Install the pinned hls.js distribution under the ignored build directory."""
import base64
import hashlib
import io
from pathlib import Path
import tarfile
import urllib.request

dest = Path(__file__).resolve().parents[2] / "build/player"
dest.mkdir(parents=True, exist_ok=True)
with urllib.request.urlopen("https://registry.npmjs.org/hls.js/-/hls.js-1.6.13.tgz", timeout=45) as response:
    data = response.read()
if base64.b64encode(hashlib.sha512(data).digest()).decode() != "hNEzjZNHf5bFrUNvdS4/1RjIanuJ6szpWNfTaX5I6WfGynWXGT7K/YQLYtemSvFExzeMdgdE4SsyVLJbd5PcZA==":
    raise RuntimeError("Unexpected hls.js integrity")
with tarfile.open(fileobj=io.BytesIO(data)) as package:
    for name in ("dist/hls.min.js", "LICENSE"):
        (dest / Path(name).name).write_bytes(package.extractfile("package/" + name).read())

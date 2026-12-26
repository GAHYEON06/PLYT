"""Paths and the v1.2 HTTP contract."""

from pathlib import Path
import json, os

HERE = Path(__file__).resolve().parent.parent
MEDIA = HERE.parents[1] / "media"
ROOT = Path(os.getenv("PLYT_DATA", Path.home() / ".plyt-v12")).resolve()
ROOT.mkdir(parents=True, exist_ok=True)
BASE = os.getenv("PLYT_ORIGIN", "http://localhost:5173").rstrip("/")
spec = json.loads((HERE / "spec.json").read_text("utf8"))
routes = json.loads((HERE / "routes.json").read_text())


def client_urls(value, origin, share_origin, field=""):
    if isinstance(value, dict):
        return {k: client_urls(v, origin, share_origin, k) for k, v in value.items()}
    if isinstance(value, list):
        return [client_urls(v, origin, share_origin, field) for v in value]
    if isinstance(value, str) and field.lower().endswith("url"):
        if value.startswith(BASE + "/#"):
            return share_origin + value[len(BASE) :]
        if value.startswith(BASE + "/api/v1/"):
            return origin + value[len(BASE) :]
    return value

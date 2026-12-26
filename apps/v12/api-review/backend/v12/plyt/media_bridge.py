"""Reuse the shared WebRTC recorder and FFmpeg pipeline."""

from .config import MEDIA
import sys

sys.path[:0] = [str(MEDIA), str(MEDIA / "webrtc")]
import pipeline
from recorder import Recorder

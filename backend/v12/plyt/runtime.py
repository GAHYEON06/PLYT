"""Ephemeral resources shared by the HTTP and WebSocket handlers."""

from .common import check
from collections import defaultdict, deque
import asyncio, time

sockets = {}
tickets = {}
rates = defaultdict(deque)
cursors = {}
links = {}
pcs = {}
streams = {}
recorders = {}
lock = asyncio.Lock()


def throttle(key, n, sec, code="RATE_LIMITED"):
    q = rates[key]
    while q and q[0] < time.time() - sec:
        q.popleft()
    check(len(q) < n, 429, code)
    q.append(time.time())


strokes = defaultdict(dict)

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
    if key not in rates and len(rates) >= 20000:
        prune_rates()
        check(len(rates) < 20000, 429, code)
    q = rates[key]
    while q and q[0] < time.time() - sec:
        q.popleft()
    check(len(q) < n, 429, code)
    q.append(time.time())


def prune_rates():
    cutoff = time.time() - 600
    for k, q in list(rates.items()):
        if not q or q[-1] < cutoff:
            rates.pop(k, None)


strokes = defaultdict(dict)

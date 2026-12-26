"""Inputs for one HTTP operation and shared cursor pagination."""

from .common import check, secret
from .runtime import cursors
from aiohttp import web
import time

from dataclasses import dataclass


@dataclass(frozen=True)
class RequestContext:
    operation: int
    request: web.Request
    user: str | None
    session_key: str
    body: dict
    cookies: list

    def page(self, items):
        req = self.request
        u, q = self.user, req.query
        rows = list(items)
        n = int(q.get("limit", 20))
        check(1 <= n <= 50)
        scope = (
            u,
            req.path,
            tuple(sorted((k, v) for k, v in q.items() if k != "cursor")),
        )
        start = 0
        if "cursor" in q:
            z = cursors.get(q["cursor"])
            check(z and z[0] == scope and z[2] > time.time(), 400, "INVALID_CURSOR")
            start = z[1]
        token = None
        if start + n < len(rows):
            token = secret()
            cursors[token] = (scope, start + n, time.time() + 900)
        return dict(items=rows[start : start + n], nextCursor=token)

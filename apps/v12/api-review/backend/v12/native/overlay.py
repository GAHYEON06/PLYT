"""Sender-only Windows effects. All HWND operations run on the Tk thread."""

import asyncio, ctypes as c, io, math, re, time
from ctypes import wintypes as w
from PIL import Image, ImageDraw, ImageOps

u, g = c.windll.user32, c.windll.gdi32
for fn in (
    u.SetThreadDpiAwarenessContext,
    u.CreateWindowExW,
    u.GetForegroundWindow,
    g.CreateCompatibleDC,
    g.CreateDIBSection,
    g.SelectObject,
):
    fn.restype = c.c_void_p
ptr = c.c_void_p
ref = c.byref


def target(hwnd, pid):
    owner = w.DWORD()
    u.GetWindowThreadProcessId(hwnd, ref(owner))
    if (
        owner.value != pid
        or u.GetForegroundWindow() != hwnd
        or u.IsIconic(hwnd)
        or not u.IsWindowVisible(hwnd)
    ):
        return
    frame, client = w.RECT(), w.RECT()
    if c.windll.dwmapi.DwmGetWindowAttribute(hwnd, 9, ref(frame), 16):
        if not u.GetWindowRect(hwnd, ref(frame)):
            return
    origin = w.POINT()
    if not u.GetClientRect(hwnd, ref(client)) or not u.ClientToScreen(
        hwnd, ref(origin)
    ):
        return
    W, H = frame.right - frame.left, frame.bottom - frame.top
    x, y = origin.x - frame.left, origin.y - frame.top
    clip = max(0, x), max(0, y), min(W, x + client.right), min(H, y + client.bottom)
    if clip[2] - clip[0] >= 80 and clip[3] - clip[1] >= 60:
        return frame.left, frame.top, W, H, clip


def blit(hwnd, x, y, image):
    W, H = image.size
    dc = ptr(g.CreateCompatibleDC(None))
    header = (w.DWORD * 10)(40, W, -H, 0x200001)
    bits = ptr()
    bitmap = ptr(g.CreateDIBSection(dc, ref(header), 0, ref(bits), None, 0))
    old = None
    try:
        if not bits:
            raise c.WinError()
        old = ptr(g.SelectObject(dc, bitmap))
        data = image.convert("RGBa").tobytes("raw", "BGRa")
        c.memmove(bits, data, len(data))
        if not u.UpdateLayeredWindow(
            hwnd,
            None,
            ref(w.POINT(x, y)),
            ref(w.SIZE(W, H)),
            dc,
            ref(w.POINT()),
            0,
            ref(w.DWORD(0x01FF0000)),
            2,
        ):
            raise c.WinError()
        u.ShowWindow(hwnd, 4)
    finally:
        if old:
            g.SelectObject(dc, old)
        g.DeleteObject(bitmap)
        g.DeleteDC(dc)


if __package__:
    from .visuals import Scene, decode, sprite
else:
    from visuals import Scene, decode, sprite


class Layer(Scene):
    def __init__(self, key, client):
        self.hwnd, self.pid = map(int, key.split(":"))
        self.client = client
        self.lines = {}
        self.fx = None
        self.task = None
        self.last = None
        prev = u.SetThreadDpiAwarenessContext(ptr(-4))
        try:
            self.window = u.CreateWindowExW(
                0x080800A8,
                "STATIC",
                "PLYT effects",
                0x80000000,
                0,
                0,
                0,
                0,
                None,
                None,
                None,
                None,
            )
            if not self.window:
                raise c.WinError()
        finally:
            if prev:
                u.SetThreadDpiAwarenessContext(ptr(prev))

    def clear(self):
        if self.task:
            self.task.cancel()
        self.task = self.fx = None
        self.lines.clear()
        self.hide()

    def hide(self):
        if self.last is not None:
            u.ShowWindow(self.window, 0)
        self.last = None

    def close(self):
        self.clear()
        u.DestroyWindow(self.window)
        self.window = None

    async def load(self, ident, fx):
        try:
            async with self.client.http.get(
                self.client.base + "/images/" + ident + ".png",
                allow_redirects=False,
                timeout=1,
            ) as r:
                if r.status != 200 or not 0 < (r.content_length or 0) <= 4194304:
                    return
                image = await asyncio.to_thread(decode, await r.read())
                if self.fx is fx:
                    fx[2] = image
        except Exception:
            return  # Keep the built-in symbol on timeout or rejected image.

    def receive(self, p):
        kind = p["kind"]
        now = time.monotonic()
        if kind == "clear":
            self.lines.clear()
        elif kind == "remove":
            self.lines.pop(p["strokeId"], None)
        elif kind == "stroke":
            if len(self.lines) >= 8:
                self.lines.pop(next(iter(self.lines)))
            self.lines[p["strokeId"]] = (now, p)
        else:
            if self.task:
                self.task.cancel()
            self.fx = [now, kind, None]
            ident = p.get("assetId", "")
            if re.fullmatch("[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", ident):
                self.task = asyncio.create_task(self.load(ident, self.fx))
        self.last = ()  # invalidate cached drawing

    def tick(self, enabled):
        if not self.window:
            return
        if not enabled:
            self.clear()
            return
        if not self.fx and not self.lines:
            self.hide()
            return
        prev = u.SetThreadDpiAwarenessContext(ptr(-4))
        try:
            box = target(self.hwnd, self.pid) if prev else None
            if not box:
                self.clear()
            else:
                self.paint(box, time.monotonic())
        finally:
            if prev:
                u.SetThreadDpiAwarenessContext(ptr(prev))

    def draw(self, x, y, frame):
        blit(self.window, x, y, frame)


class Overlay:
    """Keep static strokes out of animation redraws."""

    def __init__(self, key, client):
        self.drawing = Layer(key, client)
        try:
            self.animation = Layer(key, client)
        except Exception:
            self.drawing.close()
            raise

    def receive(self, p):
        layer = (
            self.drawing
            if p["kind"] in ("stroke", "remove", "clear")
            else self.animation
        )
        layer.receive(p)

    def tick(self, enabled):
        self.drawing.tick(enabled)
        self.animation.tick(enabled)

    def clear(self):
        self.drawing.clear()
        self.animation.clear()

    def close(self):
        self.drawing.close()
        self.animation.close()

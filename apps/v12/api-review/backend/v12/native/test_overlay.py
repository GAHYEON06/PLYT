"""Exercise only a disposable PLYT test window. No input injection."""

import os, time, tkinter as tk, statistics
from overlay import Layer, Overlay, u, w, c, target, sprite, decode, Image, io
from app import App


def run():
    root = tk.Tk()
    root.title("PLYT effects test")
    root.geometry("640x360+60+60")
    root.update()
    hwnd = u.GetAncestor(root.winfo_id(), 2)
    root.focus_force()
    u.SetForegroundWindow(hwnd)
    root.update()
    layer = Layer(f"{hwnd}:{os.getpid()}", None)

    def rect():
        b = w.RECT()
        assert u.GetWindowRect(layer.window, c.byref(b))
        return b.left, b.top, b.right, b.bottom

    try:
        for _ in range(int(os.getenv("PLYT_FOCUS_WAIT", "1")) * 20):
            root.update()
            if u.GetForegroundWindow() == hwnd:
                break
            time.sleep(0.05)
        assert not target(hwnd, os.getpid() + 1)
        prev = u.SetThreadDpiAwarenessContext(c.c_void_p(-4))
        print("physical", target(hwnd, os.getpid()), prev)
        assert target(hwnd, os.getpid()), (hwnd, u.GetForegroundWindow())
        u.SetThreadDpiAwarenessContext(c.c_void_p(prev))
        style = u.GetWindowLongW(layer.window, -20)
        assert style & 0x080800A8 == 0x080800A8
        for kind in ["stone", "cheer", "ink", "custom"]:
            layer.receive(dict(kind=kind))
            layer.tick(True)
            root.update()
            assert u.IsWindowVisible(layer.window) and u.GetForegroundWindow() == hwnd
        x, y, r, b = rect()
        hit = u.WindowFromPoint(w.POINT((x + r) // 2, (y + b) // 2))
        assert u.GetAncestor(hit, 2) == hwnd
        print("PASS focus, click through, styles, PID and effects", rect())
        layer.fx[0] -= 3
        layer.tick(True)
        assert not u.IsWindowVisible(layer.window)
        stroke = dict(
            kind="stroke",
            strokeId="1",
            points=[[0.3, 0.3], [0.7, 0.7]],
            width=5,
            color="#1245ff",
        )
        layer.receive(stroke)
        layer.tick(True)
        before = rect()
        root.geometry("840x460+110+90")
        root.update()
        time.sleep(0.1)
        layer.tick(True)
        after = rect()
        print("tracking", before, after)
        assert after[0] > before[0] and after[2] - after[0] > before[2] - before[0]
        for kind in ["remove", "clear"]:
            layer.receive(dict(kind=kind, strokeId="1"))
            layer.tick(True)
            assert not u.IsWindowVisible(layer.window)
            layer.receive(stroke)
        layer.lines["1"] = (time.monotonic() - 11, stroke)
        layer.tick(True)
        assert not layer.lines
        for i in range(12):
            layer.receive(dict(stroke, strokeId=str(i)))
        assert len(layer.lines) == 8
        layer.tick(True)
        root.withdraw()
        root.update()
        layer.tick(True)
        assert not u.IsWindowVisible(layer.window) and not layer.lines
        print("PASS resize, removal, expiry, limit, hidden target")
        buf = io.BytesIO()
        Image.new("RGBA", (90, 60), "red").save(buf, "PNG")
        assert (
            sprite("custom", 0.2, decode(buf.getvalue())).getpixel((128, 128))[0] == 255
        )
        root.deiconify()
        root.update()
        u.SetForegroundWindow(hwnd)
        layer.receive(dict(kind="ink"))
        times = []
        import overlay

        original = overlay.blit
        overlay.blit = lambda hwnd, x, y, frame: frame.convert("RGBa").tobytes(
            "raw", "BGRa"
        )
        for i in range(48):
            start = time.perf_counter()
            layer.paint((0, 0, 1920, 1080, (0, 0, 1920, 1080)), layer.fx[0] + i / 30)
            times.append(1000 * (time.perf_counter() - start))
        overlay.blit = original
        print("1080p ink median ms", round(statistics.median(times), 2))
        layer.tick(False)
        assert not u.IsWindowVisible(layer.window)
        layer.receive(stroke)
        layer.tick(True)
        App.panic(
            type(
                "Stub",
                (),
                dict(
                    overlay=layer,
                    client=type("Client", (), dict(bridge=None)),
                    last=tk.StringVar(),
                ),
            )()
        )
        assert not layer.lines and not u.IsWindowVisible(layer.window)
        pair = Overlay(f"{hwnd}:{os.getpid()}", None)
        try:
            pair.receive(stroke)
            pair.receive(dict(kind="stone"))
            pair.tick(True)
            assert all(
                u.IsWindowVisible(item.window)
                for item in (pair.animation, pair.drawing)
            )
            pair.receive(dict(kind="clear"))
            pair.tick(True)
            assert not u.IsWindowVisible(pair.drawing.window) and u.IsWindowVisible(
                pair.animation.window
            )
            root.iconify()
            root.update()
            pair.tick(True)
            assert not u.IsWindowVisible(pair.animation.window)
        finally:
            pair.close()
        print("PASS PNG, disable, panic, simultaneous layers and minimize")
    finally:
        layer.close()
        root.destroy()


if __name__ == "__main__":
    run()

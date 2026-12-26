"""Shared transparent drawing primitives for live windows and saved video."""

import io, math
from PIL import Image, ImageDraw, ImageOps


def decode(data):
    if len(data) > 4 * 1024**2:
        return
    with Image.open(io.BytesIO(data), formats=["PNG"]) as im:
        if im.width * im.height > 4096**2:
            return
        im.thumbnail((512, 512))
        return im.convert("RGBA")


def sprite(kind, t, asset):
    im = Image.new("RGBA", (256, 256))
    d = ImageDraw.Draw(im)
    if asset is not None:
        icon = ImageOps.contain(asset, (240, 240))
        im.alpha_composite(icon, ((256 - icon.width) // 2, (256 - icon.height) // 2))
    elif kind == "ink":
        for i in range(16):
            a = i * math.pi / 8
            x, y = 128 + math.cos(a) * (96 + i % 3 * 8), 119 + math.sin(a) * (
                88 + i % 4 * 6
            )
            d.line((128, 119, x, y), "#191331", 4 + i % 6)
            r = 6 + i % 5
            d.ellipse((x - r, y - r, x + r, y + r), "#191331")
        d.ellipse((42, 35, 214, 194), "#191331")
        for x, h in [(76, 224), (113, 248), (170, 210)]:
            d.rounded_rectangle((x, 149, x + 13, h), 6, "#191331")
        d.arc((60, 51, 174, 153), 195, 270, "#696192", 9)
    elif kind == "stone":
        d.polygon(
            [(26, 141), (61, 58), (151, 26), (225, 100), (205, 191), (107, 225)],
            "#38344c",
        )
        d.polygon([(38, 138), (69, 66), (148, 38), (176, 125), (95, 175)], "#a5a9c1")
        d.polygon([(148, 38), (213, 103), (192, 186), (176, 125)], "#696882")
        d.line((43, 137, 72, 69, 140, 44), "#edeaff", 9)
        im = im.rotate(-min(1, t * 3) * 320, resample=Image.Resampling.BILINEAR)
    else:
        d.polygon([(27, 123), (229, 123), (128, 233)], "#ff416d")
        for x in (14, 114):
            d.ellipse((x, 36, x + 128, 164), "#ff416d")
        d.arc((34, 55, 117, 137), 185, 269, "white", 11)
        for x, y in [(201, 43), (48, 188)]:
            d.line((x - 20, y, x + 20, y), "#ffdb52", 8)
            d.line((x, y - 20, x, y + 20), "#ffdb52", 8)
    im.putalpha(im.getchannel("A").point(lambda a: a * min(0.88, max(0, (1 - t) * 5))))
    return im


class Scene:
    def __init__(self):
        self.fx = None
        self.lines = {}
        self.last = None

    def hide(self):
        self.last = None

    def paint(self, box, now):
        x, y, W, H, clip = box
        for key, (start, _) in list(self.lines.items()):
            if now - start >= 10:
                del self.lines[key]
        if self.fx and now - self.fx[0] >= 2:
            self.fx = None
        stamp = (box, tuple(self.lines), int(now * 30) if self.fx else None)
        if stamp == self.last:
            return
        left, top, right, bottom = clip
        bounds = []
        paths = []
        for _, p in self.lines.values():
            pts = [(round(a * (W - 1)), round(b * (H - 1))) for a, b in p["points"]]
            width = max(2, min(24, round(p["width"] * H / 720)))
            if len(pts) == 1:
                pts.append((pts[0][0] + 1, pts[0][1]))
            paths.append((pts, p["color"], width))
            bounds.extend(
                (a - width, b - width, a + width + 1, b + width + 1) for a, b in pts
            )
        if self.fx:
            start, kind, asset = self.fx
            t = (now - start) / 2
            size = max(
                16, int(min(right - left, bottom - top) * 0.32 * min(1, 0.45 + t * 6))
            )
            cx, cy = W * 0.5, H * 0.5
            if kind == "stone":
                q = max(0, 1 - t * 3)
                cx += W * 0.33 * q
                cy += H * (0.3 * q - 0.26 * math.sin(math.pi * q))
            elif kind in ("custom", "cheer"):
                cx, cy = W * 0.77, H * (0.72 - 0.35 * t)
            sx, sy = int(cx - size / 2), int(cy - size / 2)
            bounds.append((sx, sy, sx + size, sy + size))
        if not bounds:
            return self.hide()
        l = max(left, min(b[0] for b in bounds))
        r = min(right, max(b[2] for b in bounds))
        a = max(top, min(b[1] for b in bounds))
        b = min(bottom, max(b[3] for b in bounds))
        if r <= l or b <= a or (r - l) * (b - a) > 9000000:
            return self.hide()
        frame = Image.new("RGBA", (r - l, b - a))
        d = ImageDraw.Draw(frame)
        for pts, color, width in paths:
            d.line(
                [(px - l, py - a) for px, py in pts],
                fill=color[:7] + "bb",
                width=width,
                joint="curve",
            )
        if paths and frame.getchannel("A").histogram()[187] > W * H * 0.08:
            self.lines.clear()
            return self.paint(box, now)
        if self.fx:
            frame.alpha_composite(
                sprite(kind, t, asset).resize((size, size)), (sx - l, sy - a)
            )
        self.draw(x + l, y + a, frame)
        self.last = stamp

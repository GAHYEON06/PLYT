export type RangeMs = { startMs: number; endMs: number };
export type Point = { x: number; y: number };

export function windowAt(nowMs: number, seconds: 120 | 300 = 120): RangeMs {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0)
    throw Error("잘못된 방송 시각");
  return { startMs: Math.max(0, nowMs - seconds * 1000), endMs: nowMs };
}

export function validClip(
  range: RangeMs,
  bounds: RangeMs,
  gaps: RangeMs[] = [],
) {
  const { startMs, endMs } = range;
  return (
    Number.isSafeInteger(startMs) &&
    Number.isSafeInteger(endMs) &&
    startMs >= bounds.startMs &&
    endMs <= bounds.endMs &&
    startMs < endMs &&
    !gaps.some((g) => startMs < g.endMs && endMs > g.startMs)
  );
}

// object-fit: contain, centered. Coordinates remain relative to the video.
export function fit(w: number, h: number, vw: number, vh: number) {
  if (![w, h, vw, vh].every((n) => Number.isFinite(n) && n > 0)) return null;
  const scale = Math.min(w / vw, h / vh);
  const width = vw * scale,
    height = vh * scale;
  return { width, height, left: (w - width) / 2, top: (h - height) / 2 };
}

export function point(
  px: number,
  py: number,
  box: ReturnType<typeof fit>,
): Point | null {
  if (!box) return null;
  const x = (px - box.left) / box.width,
    y = (py - box.top) / box.height;
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
}

export function stopCapture(stream: Pick<MediaStream, "getTracks"> | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

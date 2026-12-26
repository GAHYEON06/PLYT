import { useEffect, useRef, useState, type PointerEvent } from "react";
import { fit, point, type Point } from "./media.ts";

export type Stroke = {
  id: string;
  points: Point[];
  color: string;
  width: number;
};
export type InkEvent = {
  stroke?: Stroke;
  remove?: string;
  clear?: boolean;
  effect?: string;
  at?: Point;
};
export function Drawing({
  network = false,
  readOnly = false,
  video,
  emit,
  listen,
  locked,
}: {
  network?: boolean;
  readOnly?: boolean;
  video: HTMLVideoElement | null;
  emit: (e: InkEvent) => void;
  listen: (fn: (e: InkEvent) => void) => () => void;
  locked: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState("펜");
  const [color, setColor] = useState("#52f4d0");
  const [width, setWidth] = useState(5);
  const lines = useRef<Stroke[]>([]);
  const active = useRef<{ pointer: number; line: Stroke } | null>(null);
  const effect = useRef<InkEvent | null>(null);
  const [burst, setBurst] = useState<InkEvent | null>(null);
  const [, refresh] = useState(0);
  function box() {
    const c = canvas.current!;
    return fit(
      c.clientWidth,
      c.clientHeight,
      video?.videoWidth || 16,
      video?.videoHeight || 9,
    );
  }
  function paint() {
    const c = canvas.current;
    if (!c) return;
    const b = box(),
      ctx = c.getContext("2d");
    if (!b || !ctx) return;
    const d = Math.min(2, devicePixelRatio);
    const w = Math.round(c.clientWidth * d),
      h = Math.round(c.clientHeight * d);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, c.clientWidth, c.clientHeight);
    ctx.save();
    ctx.beginPath();
    ctx.rect(b.left, b.top, b.width, b.height);
    ctx.clip();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const line of lines.current) {
      ctx.beginPath();
      ctx.strokeStyle = line.color;
      ctx.lineWidth = network
        ? Math.max(2, (line.width * b.width) / 1000)
        : line.width;
      for (const [i, p] of line.points.entries()) {
        const x = b.left + p.x * b.width,
          y = b.top + p.y * b.height;
        if (!i) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + 0.01, y);
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    const fx = effect.current;
    if (fx?.at) {
      ctx.font = "60px Segoe UI Emoji";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        fx.effect === "먹물" ? "⚫" : "🪨",
        b.left + b.width * fx.at.x,
        b.top + b.height * fx.at.y,
      );
    }
    ctx.restore();
    c.dispatchEvent(new Event("inkpaint", { bubbles: true }));
  }
  function apply(e: InkEvent) {
    if (e.clear) {
      lines.current = [];
      active.current = null;
    }
    if (e.remove)
      lines.current = lines.current.filter((l) => l.id !== e.remove);
    if (e.stroke)
      lines.current = [
        ...lines.current.filter((l) => l.id !== e.stroke!.id).slice(-99),
        e.stroke,
      ];
    if (e.clear || e.effect) {
      effect.current = e.effect ? e : null;
      setBurst(effect.current);
    }
    paint();
  }
  function publish(e: InkEvent) {
    apply(e);
    emit(e);
  }
  useEffect(() => listen(apply), [listen, video]);
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      paint();
      refresh((n) => n + 1);
    });
    observer.observe(canvas.current!);
    video?.addEventListener("resize", paint);
    return () => {
      observer.disconnect();
      video?.removeEventListener("resize", paint);
    };
  }, [video]);
  useEffect(() => {
    if (!burst) return;
    const t = setTimeout(() => {
      effect.current = null;
      setBurst(null);
      paint();
    }, 1500);
    return () => clearTimeout(t);
  }, [burst]);
  function sample(e: PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return point(e.clientX - r.left, e.clientY - r.top, box());
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    const p = sample(e);
    if (!p || active.current || e.button !== 0 || readOnly || locked) return;
    if (tool === "지우개") {
      const b = box()!;
      const line = [...lines.current]
        .reverse()
        .find((l) =>
          l.points.some(
            (q) =>
              Math.hypot((q.x - p.x) * b.width, (q.y - p.y) * b.height) < 16,
          ),
        );
      if (line) publish({ remove: line.id });
      return;
    }
    if (tool !== "펜") {
      publish({ effect: tool, at: p });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const line = {
      id: network
        ? crypto.randomUUID()
        : crypto.getRandomValues(new Uint32Array(4)).join("-"),
      points: [p],
      color,
      width,
    };
    active.current = { pointer: e.pointerId, line };
    apply({ stroke: line });
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const a = active.current,
      p = sample(e);
    if (!a || a.pointer !== e.pointerId || !p) return;
    if (a.line.points.length >= 1500)
      a.line.points = a.line.points.filter((_, i) => i % 2 === 0);
    a.line.points.push(p);
    paint();
  }
  function end(e: PointerEvent<HTMLCanvasElement>) {
    const a = active.current;
    if (!a || a.pointer !== e.pointerId) return;
    active.current = null;
    const line = a.line;
    const points =
      line.points.length <= 256
        ? line.points
        : Array.from(
            { length: 256 },
            (_, i) =>
              line.points[Math.round((i * (line.points.length - 1)) / 255)],
          );
    emit({ stroke: { ...line, points } });
  }
  const b = canvas.current ? box() : null;
  return (
    <>
      <canvas
        aria-label="그림판"
        ref={canvas}
        className="ink"
        style={{
          pointerEvents:
            readOnly || locked || tool === "재생 조작" ? "none" : "auto",
        }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onLostPointerCapture={end}
        onPointerCancel={end}
      />
      {!readOnly && (
        <div className="tools">
          {(network
            ? ["펜", "지우개", "재생 조작"]
            : ["펜", "지우개", "먹물", "돌", "재생 조작"]
          ).map((t) => (
            <button
              key={t}
              disabled={locked}
              aria-pressed={tool === t}
              onClick={() => setTool(t)}
            >
              {t}
            </button>
          ))}
          <input
            aria-label="펜 색"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
          <input
            aria-label="펜 굵기"
            type="range"
            min="1"
            max="25"
            value={width}
            onChange={(e) => setWidth(+e.target.value)}
          />
          <button
            disabled={locked}
            onClick={() => {
              const l = lines.current.at(-1);
              if (l) publish({ remove: l.id });
            }}
          >
            한 획 취소
          </button>
          <button disabled={locked} onClick={() => publish({ clear: true })}>
            전체 지우기
          </button>
        </div>
      )}
    </>
  );
}

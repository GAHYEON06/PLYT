import { useEffect, useRef, useState, type RefObject } from "react";

const stopped = new WeakSet<MediaStreamTrack>();
export function WindowInk({
  stage,
}: {
  stage: RefObject<HTMLDivElement | null>;
}) {
  const [state, set] = useState("off");
  const conn = useRef<WebSocket | null>(null);
  useEffect(() => {
    const v = stage.current?.querySelector("video");
    if (!v) return;
    const start = () => {
      const current = (v.srcObject as MediaStream | null)?.getVideoTracks()[0];
      if (
        current &&
        !stopped.has(current) &&
        !conn.current &&
        v.videoWidth &&
        v.readyState >= 2
      )
        connect();
    };
    start();
    v.addEventListener("loadeddata", start);
    return () => {
      v.removeEventListener("loadeddata", start);
      conn.current?.close();
    };
  }, [stage]);
  function connect() {
    if (conn.current) {
      const t = (
        stage.current?.querySelector("video")?.srcObject as MediaStream | null
      )?.getVideoTracks()[0];
      if (t) stopped.add(t);
      conn.current.close();
      return;
    }
    const source = stage.current?.querySelector("video");
    const track = (
      source?.srcObject as MediaStream | null
    )?.getVideoTracks()[0];
    if (!source?.videoWidth || !track) {
      set("failed");
      return;
    }
    stopped.delete(track);
    const mode = track.getSettings().displaySurface ?? "window";
    const socket = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/lab-ink?surface=" +
        mode +
        "&aspect=" +
        source.videoWidth / source.videoHeight,
    );
    conn.current = socket;
    set("select");
    let ready = false,
      pending = false,
      dirty = true;
    function changed() {
      dirty = true;
    }
    const root = stage.current!;
    root.addEventListener("inkpaint", changed);
    const close = () => socket.close();
    window.addEventListener("pagehide", close);
    let unmatched = false;
    socket.onmessage = (e) => {
      if (e.data === "unmatched") {
        unmatched = true;
        set("unmatched");
        return;
      }
      if (e.data === "probe") {
        const sample = document.createElement("canvas");
        sample.width = 64;
        sample.height = 40;
        const ctx = sample.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(source, 0, 0, 64, 40);
        const pixels = ctx.getImageData(0, 0, 64, 40).data;
        const encoded = (bytes: Uint8Array | Uint8ClampedArray) =>
          btoa(String.fromCharCode(...bytes));
        socket.send(
          encoded(new TextEncoder().encode(track.label.slice(0, 512))) +
            "|" +
            encoded(pixels),
        );
        return;
      }
      ready = true;
      set(e.data === "estimated" ? "estimated" : "ready");
    };
    const timer = setInterval(() => {
      if (
        !ready ||
        !dirty ||
        pending ||
        socket.readyState !== 1 ||
        socket.bufferedAmount > 200000
      )
        return;
      const canvas = root.querySelector("canvas");
      const video = root.querySelector("video");
      if (!canvas || !video || !video.videoWidth || !video.videoHeight) {
        close();
        return;
      }
      const scale = Math.min(
        canvas.width / video.videoWidth,
        canvas.height / video.videoHeight,
      );
      const w = video.videoWidth * scale,
        h = video.videoHeight * scale;
      if (!w || !h) return;
      const dst = document.createElement("canvas");
      const down = Math.min(1, 1600 / Math.max(w, h));
      dst.width = Math.round(w * down);
      dst.height = Math.round(h * down);
      dst
        .getContext("2d")!
        .drawImage(
          canvas,
          (canvas.width - w) / 2,
          (canvas.height - h) / 2,
          w,
          h,
          0,
          0,
          dst.width,
          dst.height,
        );
      pending = true;
      dirty = false;
      dst.toBlob((blob) => {
        pending = false;
        if (blob && socket.readyState === 1) socket.send(blob);
      });
    }, 60);
    socket.onclose = (e) => {
      clearInterval(timer);
      root.removeEventListener("inkpaint", changed);
      window.removeEventListener("pagehide", close);
      conn.current = null;
      if (ready && e.code === 1005) stopped.add(track);
      if (!unmatched) set(!ready && e.code !== 1000 ? "failed" : "off");
    };
  }
  return (
    <div>
      <button onClick={connect}>
        {state === "estimated" || state === "ready" || state === "select"
          ? "원본 표시 끄기"
          : "원본 자동 연결 재시도"}
      </button>
      <p role="status">
        {state === "unmatched"
          ? "공유 대상을 구분하지 못했어요. 원본 창을 보이게 두고 자동 연결을 다시 시도하세요."
          : state === "estimated"
            ? "탭 크기를 영상 비율로 추정했어요. 위치가 맞지 않으면 창 전체 공유로 바꿔주세요."
            : state === "ready"
              ? "원본 표시 중 · Ctrl + Alt + F8로 종료 · 다른 창으로 전환하기 전에 꺼주세요."
              : state === "select"
                ? "공유 중인 원본을 자동으로 찾고 있어요."
                : state === "failed"
                  ? "연결 실패 또는 취소 · Windows localhost에서 개발 서버를 다시 확인하세요."
                  : "Windows 전용 · 원본 창과 PLYT를 나란히 놓고, 공유할 때 자동 연결됩니다. 방 참여자의 그림도 표시됩니다."}
      </p>
    </div>
  );
}

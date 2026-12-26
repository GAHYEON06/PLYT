import { useEffect, useRef, useState } from "react";
import type Hls from "hls.js";
import { request } from "./v12";

export function Replay({
  liveId,
  streamId,
  live,
  host,
  close,
}: {
  liveId: string;
  streamId?: string;
  live: HTMLVideoElement;
  host: boolean;
  close: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [position, seek] = useState({ seconds: 30 });
  const [slider, slide] = useState(30);
  const [status, report] = useState("");
  const [error, fail] = useState("");
  const [lag, setLag] = useState(0);
  const [pip, setPip] = useState(false);
  const [pipError, setPipError] = useState(false);
  const initialMute = useRef(live.muted);
  useEffect(() => {
    live.muted = true;
    const changed = () => setPip(document.pictureInPictureElement === live);
    live.addEventListener("enterpictureinpicture", changed);
    live.addEventListener("leavepictureinpicture", changed);
    void live.play().catch(() => {});
    return () => {
      live.removeEventListener("enterpictureinpicture", changed);
      live.removeEventListener("leavepictureinpicture", changed);
      if (document.pictureInPictureElement === live)
        void document.exitPictureInPicture().catch(() => {});
      live.muted =
        host || initialMute.current || live.closest(".mini12") !== null;
    };
  }, [live, host]);
  useEffect(() => {
    const video = ref.current!;
    let player: Hls | undefined,
      disposed = false,
      timer = 0,
      retries = 0,
      generation = 0;
    function behind() {
      const ranges = video.seekable;
      return ranges.length
        ? Math.max(0, ranges.end(ranges.length - 1) - video.currentTime)
        : position.seconds;
    }
    const tick = window.setInterval(() => {
      if (video.readyState >= 2) {
        const lag = behind();
        if (lag > 120.1) {
          const ranges = video.seekable;
          video.currentTime = Math.max(
            ranges.start(0),
            ranges.end(ranges.length - 1) - 120,
          );
        }
        setLag(Math.min(120, Math.round(lag)));
      }
    }, 500);
    function clear() {
      window.clearTimeout(timer);
      video.onerror = null;
      video.onloadedmetadata = null;
      player?.destroy();
      player = undefined;
      video.removeAttribute("src");
      video.load();
    }
    async function load(seconds: number, paused = false) {
      const id = ++generation;
      clear();
      video.autoplay = !paused;
      fail("");
      report("다시보기 구간을 불러오고 있어요");
      const stale = () => disposed || generation !== id;
      function retry() {
        if (stale()) return;
        generation++;
        const target = video.readyState >= 2 ? behind() : seconds;
        clear();
        if (++retries > 3) {
          report("");
          fail("영상을 불러오지 못했어요. 잠시 후 다시 시도하세요.");
          return;
        }
        report("최신 저장 구간에 다시 연결하고 있어요");
        timer = window.setTimeout(() => void load(target, paused), 1500);
      }
      try {
        const [data, { default: Hls }] = await Promise.all([
          request(52, { liveId }, undefined, {
            offsetMs: 0,
            ...(streamId ? { streamId } : {}),
          }),
          import("hls.js"),
        ]);
        if (stale()) return;
        const span = Math.min(120, (data.latestMs - data.earliestMs) / 1000);
        const offset = Math.min(span, Math.max(1, seconds));
        report(
          [
            seconds > span ? "저장된 첫 장면부터 재생해요" : "",
            data.gaps.length ? "누락된 구간은 건너뛰어요" : "",
          ]
            .filter(Boolean)
            .join(" · "),
        );
        setLag(Math.round(offset));
        if (Hls.isSupported()) {
          player = new Hls({
            startPosition: Math.max(0, span - offset),
            backBufferLength: 4,
            maxBufferLength: 15,
            liveSyncDuration: 2,
            initialLiveManifestSize: 1,
          });
          player.on(Hls.Events.ERROR, (_, e) => {
            if (e.fatal) retry();
          });
          player.attachMedia(video);
          player.loadSource(data.playlistUrl);
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.onerror = retry;
          video.onloadedmetadata = () => {
            const ranges = video.seekable;
            if (ranges.length)
              video.currentTime = Math.max(
                ranges.start(0),
                ranges.end(ranges.length - 1) - offset,
              );
          };
          video.src = data.playlistUrl;
        } else {
          report("");
          fail("이 브라우저에서는 다시보기를 지원하지 않아요.");
          return;
        }
        timer = window.setTimeout(() => {
          retries = 0;
          void load(behind(), video.paused);
        }, 240000);
      } catch {
        retry();
      }
    }
    void load(position.seconds);
    return () => {
      disposed = true;
      window.clearInterval(tick);
      clear();
    };
  }, [liveId, streamId, position]);
  function jump(seconds: number) {
    slide(seconds);
    seek({ seconds });
  }
  return (
    <section className="replay12" aria-label="라이브 다시보기">
      <video
        data-testid="replay"
        ref={ref}
        muted={host || initialMute.current}
        autoPlay
        controls
        playsInline
      />
      <div className="replayBar12">
        <strong>{lag}초 전</strong>
        {[10, 30, 60, 120].map((n) => (
          <button type="button" key={n} onClick={() => jump(n)}>
            {n}초 전
          </button>
        ))}
        <button type="button" onClick={close}>
          실시간 복귀
        </button>
      </div>
      <div className="replayBar12">
        <span>−120초</span>
        <input
          aria-label="다시보기 시점"
          type="range"
          min="-120"
          max="-1"
          value={-slider}
          onChange={(e) => slide(-Number(e.target.value))}
        />
        <span>−1초</span>
        <button type="button" onClick={() => jump(slider)}>
          {slider}초 전으로 이동
        </button>
      </div>
      {document.pictureInPictureEnabled && (
        <button
          type="button"
          onClick={async () => {
            try {
              setPipError(false);
              if (pip) await document.exitPictureInPicture();
              else await live.requestPictureInPicture();
            } catch {
              setPipError(true);
            }
          }}
        >
          {pip ? "PiP 닫기" : "실시간 PiP"}
        </button>
      )}
      {pipError && <p>별도 창을 열 수 없어 화면 안의 작은 창을 유지해요.</p>}
      <span role="status">{status || error}</span>
      {error && (
        <button type="button" onClick={() => jump(position.seconds)}>
          다시 시도
        </button>
      )}
    </section>
  );
}

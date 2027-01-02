import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useReplay } from "./replay";
import { cloudRequest } from "./supabase";
import "./studio.css";

type Props = { video: HTMLVideoElement; streamId: string; studioAvailable?: boolean; busy: boolean };
type CaptureVideo = HTMLVideoElement & { captureStream?: () => MediaStream };
export function ReplayStudio({ video, streamId, busy, studioAvailable=false }: Props) {
  const player = useRef<HTMLVideoElement>(null),
    pip = useRef<HTMLVideoElement>(null);
  const pinned = useRef(false),
    recorder = useRef<MediaRecorder | null>(null);
  const [source, setSource] = useState<MediaStream | null>(null);
  const {
    bounds: [low, high],
    error,
  } = useReplay(source, player, pinned);
  const [span, setSpan] = useState<[number, number] | null>(null);
  const [a, start] = useState(0),
    [b, end] = useState(0),
    [cursor, seek] = useState(0);
  const [title, name] = useState(""),
    [status, note] = useState(""),
    [working, lock] = useState(false);
  const [result, save] = useState<Blob | null>(null),
    [url, link] = useState("");
  const [editing, edit] = useState(false),
    [published, posted] = useState(false);
  const [from, to] = span ?? [0, 1];
  const capture = !!(player.current as CaptureVideo | null)?.captureStream;
  useEffect(() => {
    let last = "";
    const sync = () => {
      const src = video.srcObject;
      const tracks =
        src instanceof MediaStream
          ? src.getTracks().filter((t) => t.readyState === "live")
          : [];
      const key = tracks
        .map((t) => t.id)
        .sort()
        .join("/");
      if (last === key) return;
      last = key;
      setSource(
        tracks.some((t) => t.kind === "video") ? new MediaStream(tracks) : null,
      );
      setSpan(null);
    };
    sync();
    const timer = setInterval(sync, 700);
    return () => clearInterval(timer);
  }, [video]);
  useEffect(() => {
    if (!result) {
      link("");
      return;
    }
    const u = URL.createObjectURL(result);
    link(u);
    return () => URL.revokeObjectURL(u);
  }, [result]);
  useEffect(() => {
    if (!span) return;
    const v = player.current!,
      old = video.muted;
    pinned.current = true;
    video.muted = true;
    if (pip.current) pip.current.srcObject = source;
    const timer = setTimeout(() => {
      setSpan(null);
      note("편집 시간이 만료됐어요. 다시 구간을 선택해 주세요.");
    }, 180000);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (!recorder.current) setSpan(null);
      }
    };
    document.addEventListener("keydown", escape, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", escape, true);
      pinned.current = false;
      const r = recorder.current;
      if (r) {
        r.onstop = null;
        if (r.state !== "inactive") r.stop();
        recorder.current = null;
      }
      v.pause();
      video.muted = old;
      save(null);
      lock(false);
    };
  }, [span, source, video]);
  function open() {
    const t = Math.max(low, high - 15);
    setSpan([low, high]);
    start(t);
    end(high);
    seek(t);
    name("");
    note("");
    edit(false);
    posted(false);
    player.current!.currentTime = t;
    void player.current!.play().catch(() => note("재생 버튼을 눌러 주세요."));
  }
  function preview() {
    const v = player.current!;
    v.currentTime = a;
    seek(a);
    void v.play().catch(() => note("재생할 수 없는 구간이에요."));
  }
  async function exportClip() {
    const v = player.current as CaptureVideo;
    if (
      !capture ||
      working ||
      a < from ||
      b > to ||
      Math.round((b - a) * 1000) < 1000
    )
      return;
    lock(true);
    note("선택한 구간을 재생하며 저장하고 있어요.");
    try {
      v.pause();
      v.playbackRate = 1;
      if (Math.abs(v.currentTime - a) > 0.01) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(reject, 4000);
          v.addEventListener(
            "seeked",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
          v.currentTime = a;
        });
      }
      if (!pinned.current) return;
      const media = v.captureStream!();
      if (!media.getVideoTracks().length) throw Error();
      const r = new MediaRecorder(media, {
        videoBitsPerSecond: Math.max(
          220000,
          Math.min(1800000, 27500000 / (b - a) - 96000),
        ),
        audioBitsPerSecond: 64000,
      });
      recorder.current = r;
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        recorder.current = null;
        lock(false);
        if (!chunks.length || v.currentTime < b - 0.25) {
          note("녹화가 중단됐어요. 다시 시도해 주세요.");
          return;
        }
        const file = new Blob(chunks, { type: r.mimeType });
        save(file);
        note(
          file.size > 4000000
            ? "4MB를 초과해 다운로드만 가능해요. 구간을 줄여 주세요."
            : "클립이 준비됐어요.",
        );
      };
      const watchdog = setTimeout(
        () => {
          if (recorder.current === r && r.state !== "inactive") r.stop();
        },
        (b - a) * 1000 + 5000,
      );
      r.addEventListener("stop", () => clearTimeout(watchdog), { once: true });
      r.start(300);
      await v.play();
    } catch {
      const r = recorder.current;
      if (r && r.state !== "inactive") r.stop();
      recorder.current = null;
      lock(false);
      note("이 브라우저에서 구간을 저장하지 못했어요.");
    }
  }
  async function upload(visibility: string) {
    if (!result || !title.trim() || working || published) return;
    if (
      visibility === "public" &&
      !confirm(
        "이 클립을 모든 사용자가 볼 수 있는 커뮤니티와 숏츠에 게시할까요?",
      )
    )
      return;
    lock(true);
    const data = new FormData();
    data.set("file", result, "clip");
    data.set("streamId", streamId);
    data.set("durationMs", String(Math.round((b - a) * 1000)));
    data.set("title", title.trim());
    data.set("visibility", visibility);
    try {
      if (!studioAvailable && visibility==="public") return;
      await cloudRequest(studioAvailable?114:110, {}, data, {}, undefined);
      posted(true);
      window.dispatchEvent(new Event("plyt:posted"));
      note(
        visibility === "public"
          ? "커뮤니티에 게시했어요."
          : studioAvailable ? "내 클립에 저장했어요." : "비공개 녹화에 저장했어요.",
      );
    } catch {
      note("서버에 저장하지 못했어요. 다운로드하거나 다시 시도해 주세요.");
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <button
        disabled={busy || high - low < 1 || !!error}
        onClick={open}
        title={error || "시청한 구간 중 최근 120초"}
      >
        되감기 {Math.floor(high - low)}초
      </button>
      {error && <small>{error}</small>}
      {!span && status.includes("만료") && <small>{status}</small>}
      {createPortal(
        <div
          className="plytStudio"
          hidden={!span}
          role="dialog"
          aria-modal="true"
          aria-label={editing ? "클립 에디터" : "다시 보기"}
        >
          <section>
            <header>
              <b>{editing ? "클립 에디터" : "다시 보는 중"}</b>
              <button
                disabled={working}
                aria-label="닫기"
                onClick={() => setSpan(null)}
              >
                ×
              </button>
            </header>
            {editing && (
              <input
                placeholder="클립 제목"
                aria-label="클립 제목"
                maxLength={80}
                value={title}
                disabled={working || published}
                onChange={(e) => name(e.target.value)}
              />
            )}
            <div className="plytPreview">
              <video
                ref={player}
                playsInline
                controls={!working}
                onSeeking={(e) => {
                  const v = e.currentTarget;
                  if (span && v.currentTime < from - 0.05) v.currentTime = from;
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  seek(v.currentTime);
                  if (span && v.currentTime >= b) {
                    v.pause();
                    const r = recorder.current;
                    if (r?.state === "recording") r.stop();
                  }
                }}
              />
              {span && (
                <aside>
                  <video ref={pip} muted playsInline autoPlay />
                  <b>LIVE</b>
                </aside>
              )}
            </div>
            <div className="plytTimeline">
              <input
                type="range"
                aria-label="재생 위치"
                min={from}
                max={to}
                step=".01"
                value={cursor}
                disabled={working}
                onChange={(e) => {
                  player.current!.currentTime = +e.target.value;
                  seek(+e.target.value);
                }}
              />
              <div>
                <span>−{Math.round(to - from)}초</span>
                <strong>{Math.max(0, Math.round(to - cursor))}초 전</strong>
                <span>열었을 때</span>
              </div>
              {editing && (
                <fieldset disabled={working || published}>
                  <label>
                    시작
                    <input
                      type="range"
                      min={from}
                      max={b - 1}
                      step=".01"
                      value={a}
                      onChange={(e) => {
                        start(+e.target.value);
                        player.current!.currentTime = +e.target.value;
                        save(null);
                        note("");
                      }}
                    />
                    {(to - a).toFixed(1)}초 전
                  </label>
                  <label>
                    끝
                    <input
                      type="range"
                      min={a + 1}
                      max={to}
                      step=".01"
                      value={b}
                      onChange={(e) => {
                        end(+e.target.value);
                        save(null);
                        note("");
                      }}
                    />
                    {(to - b).toFixed(1)}초 전
                  </label>
                </fieldset>
              )}
            </div>
            <footer>
              {!editing ? (
                <>
                  <button onClick={() => setSpan(null)}>
                    실시간으로 돌아가기
                  </button>
                  <button
                    className="primary"
                    disabled={!capture}
                    onClick={() => edit(true)}
                  >
                    클립 생성
                  </button>
                </>
              ) : (
                <>
                  <button disabled={working} onClick={preview}>
                    구간 미리보기
                  </button>
                  {!result ? (
                    <button
                      className="primary"
                      disabled={working || !title.trim()}
                      onClick={exportClip}
                    >
                      생성하기 · {(b - a).toFixed(1)}초
                    </button>
                  ) : (
                    <>
                      <a
                        href={url}
                        download={
                          (title.trim() || "PLYT") +
                          (result.type.includes("mp4") ? ".mp4" : ".webm")
                        }
                      >
                        다운로드
                      </a>
                      {result.size <= 4000000 && !published && (
                        <>
                          <button
                            disabled={working || !title.trim()}
                            onClick={() => upload("private")}
                          >
                            비공개 저장
                          </button>
                          <button
                            className="primary"
                            disabled={!studioAvailable || working || !title.trim()}
                            onClick={() => upload("public")}
                          >
                            {studioAvailable?"공개 게시":"공개 게시 준비 중"}
                          </button>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </footer>
            <small role="status">
              {!capture ? "이 브라우저에서는 다시 보기만 가능해요." : status}
            </small>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}

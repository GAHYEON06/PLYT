import { useState, useEffect, useRef } from "react";
type Status = {
  role?: "owner" | "viewer";
  busy?: boolean;
  live: boolean;
  viewers: number;
  recording: string;
  streamId: string | null;
  audio: boolean;
};
type Peer = { pc: RTCPeerConnection; key?: string; role: "publish" | "view" };
async function request(ticket: string, path: string, body?: object) {
  const r = await fetch(
    "/rtc/" + path,
    body
      ? {
          method: "POST",
          headers: {
            "X-Plyt-Room": ticket,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          keepalive: path === "leave" || path === "cancel",
        }
      : {
          headers: { "X-Plyt-Room": ticket },
          signal: AbortSignal.timeout(5000),
        },
  );
  if (!r.ok) {
    const code = await r.text();
    const errors: Record<string, string> = {
      WAIT: "첫 녹화 구간이 완성될 때까지 기다리세요.",
      EXPIRED: "선택 구간이 만료됐어요. 범위를 다시 불러오세요.",
      INVALID_RANGE: "선택 구간을 처리할 수 없어요. 시작이나 끝을 조금 줄여 다시 시도해 주세요.",
      MISSING: "녹화 파일을 찾을 수 없어요. 구간을 다시 불러오세요.",
      FORBIDDEN: "이 계정의 편집 권한을 확인해 주세요.",
      CHANGED: "방송이 바뀌었습니다.",
      BUSY: "다른 클립 처리 중입니다.",
      WORKER_FAILED: "서버 녹화 경로와 처리 상태를 확인하세요.",
    };
    throw Error(
      errors[code] ||
        (r.status === 409
          ? "방송 상태가 바뀌었거나 녹화를 마무리하고 있어요."
          : r.status === 429
            ? "시청 인원이 가득 찼어요."
            : "미디어 서버 연결을 확인하세요."),
    );
  }
  return r.json();
}
export function useRelay(ticket: string, replay: string) {
  const peer = useRef<Peer | null>(null);
  const [status, show] = useState<Status | null>(null);
  const [message, notice] = useState("");
  const [remote, receive] = useState<MediaStream | null>(null);
  const [role, change] = useState<Peer["role"] | null>(null);
  function stop(reason = "연결 종료") {
    const p = peer.current;
    peer.current = null;
    p?.pc.close();
    receive(null);
    change(null);
    notice(reason);
    if (p?.key)
      request(ticket, "leave", { key: p.key }).catch(() => {
        if (!peer.current) notice("서버 종료 응답을 확인하지 못했어요.");
      });
  }
  useEffect(() => {
    show(null);
    notice("");
    if (!import.meta.env.DEV || !ticket) return;
    let done = false,
      timer = 0;
    async function poll() {
      try {
        const data = await request(ticket, "status");
        if (!done) {
          show(data);
          if (
            !data.live &&
            peer.current?.role === "view" &&
            peer.current.pc.connectionState === "connected"
          )
            stop("방송이 종료됐어요.");
        }
      } catch {
        if (!done) show(null);
      }
      if (!done) timer = window.setTimeout(poll, 2500);
    }
    poll();
    const end = () => stop();
    window.addEventListener("pagehide", end);
    return () => {
      done = true;
      clearTimeout(timer);
      end();
      window.removeEventListener("pagehide", end);
    };
  }, [ticket]);
  async function connect(stream?: MediaStream) {
    if (peer.current) return;
    const pc = new RTCPeerConnection({ iceServers: [] });
    const p: Peer = { pc, role: stream ? "publish" : "view" };
    peer.current = p;
    change(p.role);
    notice("서버 연결 중…");
    try {
      if (stream) {
        for (const track of stream.getTracks())
          pc.addTransceiver(track, {
            direction: "sendonly",
            streams: [stream],
          });
        stream.getVideoTracks()[0].addEventListener(
          "ended",
          () => {
            if (peer.current === p) stop();
          },
          { once: true },
        );
      } else {
        const incoming = new MediaStream();
        pc.ontrack = (e) => {
          if (peer.current === p) {
            incoming.addTrack(e.track);
            if (incoming.getVideoTracks().length) receive(incoming);
          }
        };
        for (const kind of ["video", "audio"])
          pc.addTransceiver(kind, { direction: "recvonly" });
      }
      pc.onconnectionstatechange = () => {
        if (peer.current !== p) return;
        if (pc.connectionState === "connected")
          notice(stream ? "서버 송출 연결됨" : "서버 시청 연결됨");
        if (["closed", "failed"].includes(pc.connectionState))
          stop("영상 연결 종료");
      };
      await pc.setLocalDescription(await pc.createOffer());
      if (pc.iceGatheringState !== "complete")
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 4000);
          pc.onicegatheringstatechange = () => {
            if (pc.iceGatheringState === "complete") {
              clearTimeout(t);
              resolve();
            }
          };
        });
      if (peer.current !== p) return;
      const answer = await request(ticket, "offer/" + p.role, {
        sdp: pc.localDescription!.sdp,
      });
      if (peer.current !== p) {
        await request(ticket, "leave", { key: answer.key });
        return;
      }
      p.key = answer.key;
      await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
      setTimeout(() => {
        if (peer.current === p && pc.connectionState !== "connected")
          stop("연결 시간 초과 · 방송 서버와 네트워크를 확인하세요.");
      }, 15500);
    } catch (e) {
      if (peer.current === p) stop((e as Error).message);
    }
  }
  return { replay, ticket, remote, status, message, role, stop, connect };
}

type Edit = {
  start: number;
  end: number;
  origin: number;
  sessionId: string;
  expiresAt: number;
};
function ServerClip({ id, ticket }: { id: string; ticket: string }) {
  const [range, set] = useState<Edit | null>(null);
  const [from, start] = useState(0),
    [to, end] = useState(0);
  const [busy, wait] = useState(false),
    [message, notice] = useState("");
  const [result, save] = useState<{
    mp4: string;
    jpg: string;
    durationMs: number;
  } | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const until = useRef<number | null>(null);
  useEffect(() => {
    const v = video.current;
    if (!range || !v) return;
    let ended = false,
      destroy = () => {};
    const src = "/rtc/vod/" + range.sessionId + "/index.m3u8";
    import("hls.js").then(({ default: Hls }) => {
      if (ended) return;
      if (Hls.isSupported()) {
        const h = new Hls({ maxBufferLength: 12 });
        h.on(Hls.Events.ERROR, (_, e) => {
          if (e.fatal)
            notice("서버 미리보기를 읽지 못했어요. 구간을 다시 불러오세요.");
        });
        h.loadSource(src);
        h.attachMedia(v);
        destroy = () => h.destroy();
      } else v.src = src;
    });
    const release = () => {
      if (ended) return;
      ended = true;
      destroy();
      request(ticket, "cancel", {
        streamId: id,
        sessionId: range.sessionId,
      }).catch(() => {});
    };
    window.addEventListener("pagehide", release);
    const t = setTimeout(
      () => {
        set(null);
        notice("편집 시간이 만료됐어요. 다시 불러오세요.");
      },
      Math.max(0, range.expiresAt * 1000 - Date.now()),
    );
    return () => {
      clearTimeout(t);
      window.removeEventListener("pagehide", release);
      release();
    };
  }, [range, id]);
  function seek(ms: number) {
    const el = video.current;
    if (el && range && el.readyState) {
      el.pause();
      el.currentTime = (ms - range.origin) / 1000;
    }
  }
  async function run(make: boolean) {
    wait(true);
    notice("");
    try {
      if (make)
        save(
          await request(ticket, "clip", {
            streamId: id,
            start: from,
            end: to,
            sessionId: range?.sessionId,
          }),
        );
      else {
        const r = await request(ticket, "range", { streamId: id });
        set(r);
        start(Math.max(r.start, r.end - 20000));
        end(r.end);
      }
    } catch (e) {
      notice((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      <button disabled={busy} onClick={() => run(false)}>
        서버 녹화 구간 불러오기
      </button>
      {range && (
        <>
          <video
            ref={video}
            controls
            muted
            aria-label="서버 녹화 미리보기"
            onLoadedMetadata={() => seek(from)}
            onTimeUpdate={(e) => {
              if (
                until.current !== null &&
                e.currentTarget.currentTime >= until.current
              ) {
                e.currentTarget.pause();
                until.current = null;
              }
            }}
          />
          <button
            disabled={busy || from >= to}
            onClick={() => {
              seek(from);
              until.current = (to - range.origin) / 1000;
              video.current
                ?.play()
                .catch(() => notice("미리보기 준비 중입니다."));
            }}
          >
            서버 선택 구간 재생
          </button>
          <button disabled={busy} onClick={() => set(null)}>
            편집 닫기
          </button>
          <p>
            방송 기준 {range.start / 1000} ~ {range.end / 1000}초 · 최대 120초 ·
            편집 보호 5분
          </p>
          <label>
            시작 {from / 1000}초
            <input
              type="range"
              disabled={busy}
              min={range.start}
              max={range.end}
              value={from}
              onChange={(e) => {
                start(+e.target.value);
                seek(+e.target.value);
              }}
            />
          </label>
          <label>
            종료 {to / 1000}초
            <input
              type="range"
              disabled={busy}
              min={range.start}
              max={range.end}
              value={to}
              onChange={(e) => {
                end(+e.target.value);
                seek(+e.target.value);
              }}
            />
          </label>
          <p>선택 길이 {(Math.max(0, to - from) / 1000).toFixed(2)}초</p>
          {from >= to && <p role="alert">종료 시간을 시작 시간보다 뒤로 옮겨 주세요.</p>}
          <button disabled={busy || to - from <= 2000} onClick={() => {
            end(to - 1000);
            seek(to - 1000);
          }}>끝 1초 줄이기</button>
          <button disabled={busy} onClick={() => { start(range.start); end(range.end); seek(range.start); }}>전체 구간 선택</button>
          <button disabled={busy || from >= to} onClick={() => run(true)}>
            서버 클립 생성
          </button>
        </>
      )}
      <p role="status">{busy ? "서버에서 처리 중…" : message}</p>
      {result && (
        <>
          <video
            aria-label="서버 클립"
            controls
            poster={"data:image/jpeg;base64," + result.jpg}
            src={"data:video/mp4;base64," + result.mp4}
          />
          <section>
            <a download="plyt.mp4" href={"data:video/mp4;base64," + result.mp4}>
              서버 MP4 저장 ({result.durationMs / 1000}초)
            </a>
            <a
              download="plyt.jpg"
              href={"data:image/jpeg;base64," + result.jpg}
            >
              서버 썸네일 저장
            </a>
          </section>
        </>
      )}
    </div>
  );
}
const states: Record<string, string> = {
  idle: "대기",
  starting: "시작 중",
  recording: "녹화 중",
  failed: "녹화 실패",
  finished: "녹화 완료",
};
export function Relay({
  relay: r,
  local,
  disabled,
  reset,
}: {
  relay: ReturnType<typeof useRelay>;
  local: MediaStream | null;
  disabled: boolean;
  reset: () => void;
}) {
  const s = r.status;
  const [expanded, expand] = useState(false);
  return (
    <article>
      <h2>방 라이브 · 서버 중계</h2>
      <p>
        {s
          ? (s.busy ? "다른 방송 중계 중" : s.live ? "방송 중" : "방송 대기") +
            " · 시청 " +
            s.viewers +
            "/4 · " +
            states[s.recording] +
            (s.live && s.audio ? " · 소리 포함" : "")
          : "미디어 서버 연결 확인 중"}
      </p>
      <small>
        이 PC에서 공유하는 개발 방송실입니다. 송출하면 자동으로 녹화되며 종료
        후에도 서버에 파일이 남습니다. 방마다 송출자 1명과 시청자 최대
        4명이 연결되며 다시보기와 클립은 이 방에서만 표시됩니다.
      </small>
      <section>
        {r.role ? (
          <button onClick={() => (r.role === "publish" ? reset() : r.stop())}>
            {r.role === "view" ? "서버 시청 종료" : "서버 송출 종료"}
          </button>
        ) : (
          <>
            <button
              disabled={disabled || !s || s.role !== "owner" || s.busy || s.live || !local}
              onClick={() => local && r.connect(local)}
            >
              서버 송출 및 녹화
            </button>
            <button
              disabled={disabled || !!local || !s?.live || s.viewers >= 4}
              onClick={() => r.connect()}
            >
              서버 방송 시청
            </button>
          </>
        )}
      </section>
      {!local && !r.role && (
        <small>
          송출하려면 아래 화면 공유 미리보기에서 공유 대상을 먼저 선택하세요.
        </small>
      )}
      <p role="status">{r.message}</p>
      {s && (
        <details onToggle={(e) => expand(e.currentTarget.open)}>
          <summary>다시보기와 클립 열기</summary>
          {expanded && (
            <iframe
              title="다시보기와 클립"
              src={"/replay/" + r.replay + "/"}
              style={{ width: "100%", height: 900, border: 0 }}
            />
          )}
        </details>
      )}
      {s?.streamId && (
        <ServerClip ticket={r.ticket} key={s.streamId} id={s.streamId} />
      )}
    </article>
  );
}

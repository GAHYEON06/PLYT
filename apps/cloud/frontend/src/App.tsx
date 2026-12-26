import { Relay, useRelay } from "./Relay";
import { Backend } from "./Backend";
import { WindowInk } from "./WindowInk";
import { useEffect, useRef, useState } from "react";
import { Drawing } from "./Drawing";
import { RoomPanel, useRoom } from "./room";
import { useReplay } from "./replay";
import { Library, save, exportRange } from "./Library";
import { windowAt, validClip, stopCapture, type RangeMs } from "./media";

export function App() {
  const [person, user] = useState<import("./client").Person | null>(null);
  const room = useRoom(person?.id);
  const stage = useRef<HTMLDivElement>(null);
  const v = useRef<HTMLVideoElement>(null),
    past = useRef<HTMLVideoElement>(null);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [file, setFile] = useState("");
  const [msg, status] = useState("빈 화면에서도 바로 그릴 수 있어요.");
  const [busy, wait] = useState(false);
  const [sound, unmute] = useState(false);
  const [offset, delay] = useState(0);
  const [bounds, limit] = useState<RangeMs | null>(null);
  const [range, cut] = useState<RangeMs>({ startMs: 0, endMs: 0 });
  const [title, label] = useState("");
  const [version, bump] = useState(0);
  const [epoch, clear] = useState(0);
  const [recording, enable] = useState(false);
  const [saving, loading] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const preview = useRef(false);
  const lan = import.meta.env.MODE === "lan";
  const relay = useRelay(lan ? "" : room.ticket, room.replay);
  const remote = room.remote || relay.remote;
  const source = remote || local;
  useEffect(() => {
    if (room.remote && relay.role)
      relay.stop("테스트 방 영상을 우선 표시합니다.");
  }, [room.remote, relay.role]);
  const replay = useReplay(recording ? source : null, past);
  const [min, max] = replay.bounds;
  const host = room.me && room.me === room.state.host;
  const rewind = offset > 0;
  const locked =
    rewind || saving || !room.state.enabled || Boolean(room.key && !room.me);
  const target = () => (rewind ? past.current! : v.current!);
  const previousRoom = useRef(room.me);
  useEffect(() => {
    if (previousRoom.current && previousRoom.current !== room.me) reset();
    previousRoom.current = room.me;
  }, [room.me]);
  function reset() {
    controller.current?.abort();
    room.stop();
    if (relay.role) relay.stop();
    stopCapture(local);
    setLocal(null);
    setFile("");
    enable(false);
    delay(0);
    limit(null);
    clear((x) => x + 1);
    unmute(false);
    status("미디어 연결을 종료했어요.");
  }
  useEffect(() => {
    if (!local) return;
    const track = local.getVideoTracks()[0];
    const end = () => reset();
    track.onended = end;
    window.addEventListener("pagehide", end);
    return () => {
      track.onended = null;
      stopCapture(local);
      window.removeEventListener("pagehide", end);
    };
  }, [local]);
  useEffect(
    () => () => {
      if (file) URL.revokeObjectURL(file);
    },
    [file],
  );
  useEffect(() => {
    preview.current = false;
    controller.current?.abort();
    limit(null);
    delay(0);
    enable(false);
    const el = v.current!;
    el.pause();
    el.srcObject = source;
    if (source) {
      el.removeAttribute("src");
      el.muted = true;
      el.play().catch(() => status("재생 버튼을 눌러주세요."));
      if (remote) {
        setFile("");
        setLocal(null);
        status("친구의 라이브를 수신하고 있어요.");
      }
    } else if (file) {
      el.muted = false;
      el.src = file;
    } else {
      el.removeAttribute("src");
      el.load();
    }
  }, [source, file]);
  function select(b: RangeMs) {
    limit(b);
    cut({ startMs: Math.max(b.startMs, b.endMs - 35000), endMs: b.endMs });
  }
  async function capture() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      status("화면 공유는 localhost 또는 HTTPS에서 열어주세요.");
      return;
    }
    reset();
    wait(true);
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      setLocal(s);
      status(
        "내 미리보기 · 소리 트랙 " +
          (s.getAudioTracks().length ? "있음" : "없음") +
          " · 방 송출 전에는 나만 볼 수 있어요.",
      );
    } catch {
      status("화면 공유가 취소됐거나 권한이 없어요.");
    } finally {
      wait(false);
    }
  }
  function back(n: number) {
    preview.current = false;
    if (!n) {
      past.current!.pause();
      delay(0);
      limit(null);
      return;
    }
    const time = Math.max(min, max - n);
    delay(max - time);
    past.current!.currentTime = time;
    past.current!.play().catch(() => status("과거 영상을 재생할 수 없어요."));
    select({ startMs: Math.ceil(min * 1000), endMs: Math.floor(max * 1000) });
    cut({ startMs: Math.ceil(time * 1000), endMs: Math.floor(max * 1000) });
  }
  function seek(k: keyof RangeMs, ms: number) {
    preview.current = false;
    const el = target();
    el.pause();
    el.currentTime = ms / 1000;
    cut({ ...range, [k]: ms });
  }
  function tick(el: HTMLVideoElement) {
    if (el !== target()) return;
    if (preview.current && el.currentTime >= range.endMs / 1000) {
      preview.current = false;
      el.pause();
      el.currentTime = range.endMs / 1000;
    }
  }
  const valid =
    bounds &&
    validClip(range, bounds) &&
    (!rewind || range.startMs >= Math.ceil(min * 1000));
  async function store() {
    if (!valid || controller.current) return;
    preview.current = false;
    loading(true);
    const ac = new AbortController();
    controller.current = ac;
    try {
      const blob = await exportRange(
        target(),
        range.startMs / 1000,
        range.endMs / 1000,
        ac.signal,
      );
      await save(title.trim() || "PLYT " + new Date().toLocaleString(), blob);
      bump((x) => x + 1);
      status("보관함에 저장했어요.");
      label("");
    } catch (e) {
      status(e instanceof Error ? e.message : "저장 실패");
    } finally {
      controller.current = null;
      loading(false);
    }
  }
  useEffect(() => {
    if (!source && !file) status("빈 화면에서도 바로 그릴 수 있어요.");
  }, [source, file]);
  const cheer = room.support;
  return (
    <main>
      <header>PLYT　 /　 PLAY LAB　<a href="/v1">라이브 · 클립 v1.2</a></header>
      <h1>같이 보고, 그리고, 남기기</h1>
      <p>
        개발용 테스트 · 방에 들어가면 그림과 메시지가 참여자에게 전달됩니다.
        화면은 송출 버튼을 눌러야 공유돼요.
      </p>
      <Backend person={person} user={user} />
      {person ? (
        <RoomPanel key={room.key} room={room} />
      ) : (
        <p>
          로그인하면{" "}
          {location.hash
            ? "초대받은 방에 입장합니다."
            : "방을 만들고 친구를 초대할 수 있어요."}
        </p>
      )}
      {lan && (
        <p>
          같은 Wi-Fi 테스트 · 방송자는 화면 공유 미리보기 후 이 방에 송출을
          누르세요. 시청자는 자동으로 연결됩니다.
        </p>
      )}
      {!lan && room.me && (
        <Relay
          key={room.me}
          relay={relay}
          reset={reset}
          local={local}
          disabled={!!room.remote || !!host || !!file || busy || saving}
        />
      )}

      {import.meta.env.DEV && !local && !remote && (
        <p>
          Windows에서 공유를 시작하면 원본 창을 자동으로 찾습니다. 방 참여자의
          그림과 효과도 원본 위에 보입니다.
        </p>
      )}
      <section>
        <button
          disabled={busy || saving || !!remote || !!relay.role}
          onClick={capture}
        >
          화면 공유 미리보기
        </button>
        <label>
          영상 열기{" "}
          <input
            type="file"
            disabled={busy || saving || !!remote || !!relay.role}
            accept="video/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                reset();
                setFile(URL.createObjectURL(f));
                status(f.name);
              }
              e.target.value = "";
            }}
          />
        </label>
        {(local || file) && <button onClick={reset}>종료</button>}
        {local && !relay.role && room.me && !room.state.host && (
          <button onClick={() => room.broadcast(local)}>이 방에 송출</button>
        )}
        {host && !relay.role && <button onClick={reset}>송출 중지</button>}
      </section>
      <p role="status">{msg}</p>
      {import.meta.env.DEV && local && !locked && !remote && (
        <WindowInk key={epoch} stage={stage} />
      )}
      <div ref={stage} className="player">
        <div className="stage">
          <video
            aria-label="현재 영상"
            className={rewind ? "pip" : ""}
            ref={v}
            playsInline
            muted={!!local || rewind || (!sound && !!source)}
            controls={!!file && !saving}
            controlsList="nofullscreen"
            onLoadedMetadata={() => {
              const el = v.current!;
              if (file && Number.isFinite(el.duration)) {
                const b = windowAt(Math.floor(el.duration * 1000));
                select(b);
                el.currentTime = b.startMs / 1000;
              }
            }}
            onTimeUpdate={(e) => tick(e.currentTarget)}
            onError={() => {
              if (file) status("재생할 수 없는 파일입니다.");
            }}
          />
          <video
            aria-label="과거 영상"
            ref={past}
            hidden={!rewind}
            playsInline
            muted={!sound || !!local}
            controls={rewind && !saving}
            onTimeUpdate={(e) => tick(e.currentTarget)}
          />
          {!file && !source && (
            <span className="hint">여기에 펜으로 그려보세요</span>
          )}
          {cheer && (
            <div className="cheer">
              {cheer.image === "👏" ? (
                "👏"
              ) : (
                <img src={cheer.image} alt="응원" />
              )}{" "}
              {cheer.name} · {cheer.text}
            </div>
          )}
          {!rewind && (
            <Drawing
              key={epoch + room.key + room.state.host}
              video={v.current}
              locked={locked}
              listen={room.listen}
              emit={(event) => room.send({ type: "ink", event })}
            />
          )}
        </div>
      </div>
      <section>
        <button
          onClick={() =>
            stage.current
              ?.requestFullscreen()
              .catch(() => status("전체 화면 미지원"))
          }
        >
          전체 화면
        </button>
        {(file || source) && (
          <button
            disabled={saving}
            onClick={() => {
              const el = target();
              preview.current = false;
              if (el.paused) el.play().catch(() => status("재생 실패"));
              else el.pause();
            }}
          >
            재생 / 일시정지
          </button>
        )}
        {remote && (
          <button onClick={() => unmute(!sound)}>
            {sound ? "음소거" : "소리 켜기"}
          </button>
        )}
        {source && !recording && (
          <button onClick={() => enable(true)}>로컬 되감기 시작</button>
        )}
        {recording && (
          <>
            <span>
              {Math.floor(max - min)}초 확보 {replay.error}
            </span>
            <button disabled={saving || max - min < 1} onClick={() => back(35)}>
              35초 뒤로
            </button>
            <input
              type="range"
              aria-label="뒤로가기"
              disabled={saving}
              min={0}
              max={Math.floor(max - min)}
              value={Math.min(offset, Math.floor(max - min))}
              onChange={(e) => back(+e.target.value)}
            />
            {rewind && (
              <button disabled={saving} onClick={() => back(0)}>
                실시간 복귀
              </button>
            )}
            <button
              disabled={saving}
              onClick={() => {
                back(0);
                enable(false);
              }}
            >
              버퍼 비우기
            </button>
          </>
        )}
      </section>
      {bounds && (
        <article>
          <h2>
            클립 편집 · {Math.max(0, range.endMs - range.startMs) / 1000}초
          </h2>
          {(["startMs", "endMs"] as const).map((k) => (
            <label key={k}>
              {k === "startMs" ? "시작" : "종료"} {range[k] / 1000}초
              <input
                disabled={saving}
                type="range"
                min={bounds.startMs}
                max={bounds.endMs}
                value={range[k]}
                step={1}
                onChange={(e) => seek(k, +e.target.value)}
              />
            </label>
          ))}
          <section>
            <input
              placeholder="클립 제목"
              maxLength={80}
              value={title}
              onChange={(e) => label(e.target.value)}
            />
            <button
              disabled={!valid || saving}
              onClick={() => {
                preview.current = true;
                target().currentTime = range.startMs / 1000;
                target()
                  .play()
                  .catch(() => status("재생 실패"));
              }}
            >
              선택 구간 재생
            </button>
            {saving ? (
              <button onClick={() => controller.current?.abort()}>
                저장 취소
              </button>
            ) : (
              <button disabled={!valid} onClick={store}>
                클립 저장
              </button>
            )}
          </section>
          <p>
            {!valid
              ? "구간이 만료됐거나 종료 지점이 시작보다 앞에 있어요."
              : saving
                ? "선택한 구간을 실시간으로 녹화하고 있어요."
                : "WebM으로 재생 시간만큼 녹화합니다. 그림은 포함되지 않습니다."}
          </p>
        </article>
      )}
      <Library version={version} />
    </main>
  );
}

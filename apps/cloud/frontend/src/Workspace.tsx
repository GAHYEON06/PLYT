import { EmojiPicker, InviteFriend, friendRank, friendStatus } from "./FriendTools";
import inviteIcon from "./plyt-icons/UserPlus42.svg";
import "./friends.css";
import { OfficialBot, BotConversation } from "./OfficialBot";
import { HostMonitor } from "./HostMonitor";
import { DirectTools, Recordings } from "./DirectTools";
import { ProfileEditor } from "./ProfileEditor";
import "./live-ui.css";
import { ask, askName, NewRoom } from "./Dialog";
import radioIcon from "./plyt-icons/22236-Radio.svg";
import { FriendCard } from "./FriendCard";
import dmIcon from "./plyt-icons/22236-MessageCircle1.svg";
import { ranked, mergeReads, type Prefs } from "./discovery";
import { DesktopPanel } from "./DesktopPanel";
import { AddFriend, friendTarget, playerName } from "./AddFriend";
import { useEffect, useState, useRef, useCallback } from "react";
import { cloud, cloudRequest } from "./supabase";
import { request as api, realtime, rtc, type Data } from "./v12";
import {
  broadcastModes,
  captureGame,
  captureSources,
  type CaptureSource,
  type Capture,
} from "./capture12";
import { Drawing, type InkEvent } from "./Drawing";
import { Replay } from "./LiveReplay";
import type Hls from "hls.js";
import "./workspace.css";
import { Auth, NickField, CoffeeStrip, WireHome, Face, Icon } from "./Wire";
import "./wire.css";
import {
  Sheet,
  Cards,
  ChatTools,
  EffectSettings,
  NavIcon,
  Download,
} from "./Details";
import "./details.css";
import "./frames.css";
import "./dialogs.css";
import "./channels.css";
import "./screens.css";
import { promptAction } from "./Dialog";
import { Fragment } from "react";
const problem: Record<string, string> = {
  RELOGIN_REQUIRED: "다시 로그인하고 5분 안에 탈퇴를 진행해 주세요.",
  STOP_STREAM_FIRST: "진행 중인 방송을 먼저 종료해 주세요.",
  TRANSFER_ROOMS_FIRST:
    "방장인 대화방의 소유권을 이전하거나 방을 삭제해 주세요.",
  REAUTH_REQUIRED: "다시 로그인하고 5분 안에 탈퇴를 진행해 주세요.",
  TRANSFER_ROOMS: "방장인 대화방의 소유권을 이전하거나 방을 삭제해 주세요.",
  OAUTH_NOT_CONFIGURED:
    "이 로그인 서비스의 앱 키가 아직 등록되지 않았어요. 이메일 로그인은 이용할 수 있어요.",
  OAUTH_USE_PRIMARY: "소셜 로그인은 서버 PC의 기본 주소에서 이용해 주세요.",
  OAUTH_FAILED: "인증 시간이 지났거나 인증에 실패했어요. 다시 시작해 주세요.",
  OAUTH_PROFILE_REQUIRED:
    "인증된 이메일이 필요해요. 제공 동의와 이메일 인증 상태를 확인해 주세요.",
  LINK_REQUIRED:
    "이미 가입된 이메일이에요. 기존 방식으로 로그인한 뒤 내 프로필에서 연결해 주세요.",
  PROVIDER_IN_USE: "이미 연결된 소셜 계정이에요.",
  PROVIDER_MISMATCH: "현재 연결된 소셜 계정으로 다시 인증해 주세요.",
  EMAIL_MISMATCH: "PLYT와 같은 이메일을 사용하는 소셜 계정만 연결할 수 있어요.",
  LAST_LOGIN_METHOD: "로그인 방법이 하나 이상 남아 있어야 해요.",
  SESSION_EXPIRED: "로그인 시간이 지났어요. 다시 로그인해 주세요.",
  RATE_LIMITED: "요청이 많아요. 잠시 후 다시 시도해 주세요.",
  UNAUTHORIZED: "로그인이 필요해요",
  INVALID_CREDENTIALS: "이메일과 비밀번호를 확인하세요",
  TAG_SPACE_FULL:
    "이 닉네임의 태그가 모두 사용 중이에요. 다른 닉네임을 입력해 주세요.",
  EMAIL_TAKEN: "가입된 이메일이에요",
  INVALID_INPUT: "입력값을 확인하세요",
  REPLAY_NOT_READY: "첫 구간을 저장하고 있어요. 잠시 후 다시 시도하세요",
  FORBIDDEN: "접근 권한이 없어요",
  STATE_CONFLICT: "현재 상태에서 실행할 수 없어요",
  INVITE_EXPIRED: "만료되었거나 이미 사용한 초대예요",
  OUT_OF_WINDOW: "저장할 수 있는 범위를 확인하세요",
  STORAGE_FULL: "저장 공간이 부족해요. 공간을 확보한 뒤 다시 시도하세요.",
  CLIP_QUEUE_FULL: "저장 대기 중인 클립이 많아요. 잠시 후 다시 시도하세요.",
  EDIT_EXPIRED: "편집 시간이 끝났어요. 새 구간을 선택해 주세요.",
  SOURCE_MISSING: "원본 영상 일부가 사라졌어요.",
  SOURCE_INVALID: "원본 영상이나 변환 결과를 확인할 수 없어요.",
  ENCODE_TIMEOUT: "영상 처리 시간이 초과됐어요.",
  CLIP_TOO_SHORT: "1초 이상 선택하세요",
  ASSET_PENDING: "이미지 승인 대기 중이에요",
};
const fragment = new URLSearchParams(location.hash.slice(1));
const callback = location.pathname.match(
  /^\/auth\/callback\/(google|kakao)$/,
)?.[1];
const oauth = new URLSearchParams(location.search);
function ClipEditor({
  edit,
  submit,
  close,
}: {
  edit: Data;
  submit: (body: Data) => Promise<void>;
  close: () => void;
}) {
  const [start, setStart] = useState(
    Math.max(edit.earliestMs, edit.anchorMs - 20000),
  );
  const [includeEffects, setIncludeEffects] = useState(true);
  const [end, setEnd] = useState<number>(edit.anchorMs);
  const [busy, saving] = useState(false);
  const [remaining, update] = useState(300);
  const [error, warn] = useState("");
  const origin = edit.originMs ?? edit.earliestMs;
  const seconds = (ms: number) => ((ms - origin) / 1000).toFixed(1);
  const until = Date.parse(edit.expiresAt);
  useEffect(() => {
    const tick = () =>
      update(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    let player: Hls | undefined,
      disposed = false;
    void import("hls.js").then(({ default: Hls }) => {
      if (disposed) return;
      if (Hls.isSupported()) {
        player = new Hls({
          startPosition: Math.max(0, (edit.anchorMs - 20000 - origin) / 1000),
        });
        player.on(Hls.Events.ERROR, (_, e) => {
          if (e.fatal && !disposed) warn("미리보기를 불러오지 못했어요.");
        });
        player.attachMedia(video);
        player.loadSource(edit.playlistUrl);
        return;
      }
      video.src = edit.playlistUrl;
    });
    return () => {
      disposed = true;
      player?.destroy();
    };
  }, [edit]);
  function show(ms: number) {
    const v = ref.current!;
    v.pause();
    v.currentTime = (ms - origin) / 1000;
  }
  return (
    <section className="clipEditor12" role="dialog" aria-label="클립 구간 선택">
      <button
        type="button"
        className="exitWire"
        aria-label="편집 닫기"
        onClick={close}
        disabled={busy}
      >
        ×
      </button>
      <h2>클립 구간 선택</h2>
      <video
        ref={ref}
        controls
        playsInline
        autoPlay
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (!v.paused && v.currentTime >= (end - origin) / 1000) v.pause();
        }}
      />
      <p>
        선택한 길이 <strong>{((end - start) / 1000).toFixed(1)}초</strong> ·{" "}
        {remaining ? "편집 가능 " + remaining + "초" : "편집 시간 만료"}
      </p>
      <label>
        시작 {seconds(start)}초
        <input
          type="range"
          aria-label="클립 시작"
          min={edit.earliestMs}
          max={edit.anchorMs}
          step="100"
          value={start}
          onChange={(e) => {
            const ms = Math.max(
              edit.earliestMs,
              Math.min(end - 1000, +e.target.value),
            );
            setStart(ms);
            show(ms);
          }}
        />
      </label>
      <label>
        종료 {seconds(end)}초
        <input
          type="range"
          aria-label="클립 종료"
          min={edit.earliestMs}
          max={edit.anchorMs}
          step="100"
          value={end}
          onChange={(e) => {
            const ms = Math.min(
              edit.anchorMs,
              Math.max(start + 1000, +e.target.value),
            );
            setEnd(ms);
            show(ms - 50);
          }}
        />
      </label>
      <button
        disabled={busy}
        onClick={() => {
          show(start);
          void ref
            .current!.play()
            .catch(() => warn("재생 버튼을 눌러 주세요."));
        }}
      >
        선택 구간 재생
      </button>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const title = String(
            new FormData(e.currentTarget).get("title") || "",
          ).trim();
          if (!title) return warn("클립 제목을 입력해 주세요.");
          saving(true);
          warn("");
          try {
            await submit({ title, startMs: start, endMs: end, includeEffects });
          } catch (e) {
            warn(
              problem[(e as Error).message] ||
                "저장에 실패했어요. 다시 시도해 주세요.",
            );
          } finally {
            saving(false);
          }
        }}
      >
        <label>
          <input
            type="checkbox"
            checked={includeEffects}
            disabled={busy}
            onChange={(e) => setIncludeEffects(e.target.checked)}
          />
          미션 효과 · 응원 · 그림 포함
        </label>
        <small>미리보기는 원본이며 효과는 저장할 때 적용돼요.</small>
        <input
          name="title"
          placeholder="클립 제목"
          aria-label="클립 제목"
          maxLength={80}
          required
        />
        <button disabled={busy || !remaining || end - start < 1000}>
          클립 저장
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <button onClick={close} disabled={busy}>
        실시간 복귀
      </button>
    </section>
  );
}
function SideStream({ item }: { item: Data }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [retry, again] = useState(0);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let ended = false,
      dispose: (() => void) | undefined;
    const el = ref.current!;
    fail(false);
    const lost = () => {
      if (!ended) fail(true);
    };
    rtc(item.liveId, false, el, undefined, lost, item.streamId, true)
      .then((close) => {
        if (ended) close();
        else dispose = close;
      })
      .catch(lost);
    return () => {
      ended = true;
      dispose?.();
    };
  }, [item.streamId, retry]);
  useEffect(() => {
    if (!failed || retry >= 3) return;
    const t = setTimeout(() => again((n) => n + 1), 1200 * (retry + 1));
    return () => clearTimeout(t);
  }, [failed, retry]);
  return (
    <article>
      <b>
        {item.publisher.name} · {item.title}
      </b>
      <video ref={ref} controls muted autoPlay playsInline />
      {failed && <button onClick={() => again((n) => n + 1)}>다시 연결</button>}
    </article>
  );
}

export function Workspace() {
  const [deletedFiles, markDeleted] = useState<Set<string>>(() => new Set());
  function removeFile(file: string) {
    markDeleted((prev) => new Set(prev).add(file));
    setChat((old) => old.filter((m) => m.fileId !== file));
    run(() => refresh());
  }
  const [devices, showDevices] = useState(false);
  const [replay, setReplay] = useState(false);
  const [pending, track] = useState<Data>();
  const [invite, issued] = useState<Data>();
  const [people, showPeople] = useState<Data[]>([]);
  const [profileClips, showClips] = useState<Data[]>([]);
  const [renameClip, renameTarget] = useState<Data>();
  const [retryDM, setRetryDM] = useState<() => void>();
  const [socialError, showSocialError] = useState("");
  const [friendInvite, inviteFriend] = useState("");
  const [friendInput, addFriend] = useState<string>();
  const [reportUser, report] = useState<Data>();
  const [missionMark, markMission] = useState("");
  const [authorCard, toggleAuthor] = useState(false);
  const [roomFilter, filterRooms] = useState("");
  const [reaction, showReaction] = useState("");
  const [plan, setPlan] = useState("");
  const [me, setMe] = useState<Data>(),
    [view, go] = useState("홈"),
    [note, say] = useState(""),
    [home, setHome] = useState<Data>({}),
    [rows, list] = useState<Data[]>([]),
    [next, more] = useState(""),
    [room, setRoom] = useState<Data>(),
    [live, setLive] = useState<Data>(),
    [chat, setChat] = useState<Data[]>([]),
    [missions, setMissions] = useState<Data[]>([]),
    [members, setMembers] = useState<Data[]>([]),
    [edit, setEdit] = useState<Data>(),
    [clip, play] = useState<Data>(),
    [comments, setComments] = useState<Data[]>([]),
    [profile, setProfile] = useState<Data>(),
    [link, setLink] = useState(""),
    [ready, start] = useState(false),
    [job, setJob] = useState<Data>(),
    [connected, connecting] = useState(false);
  const [target, chooseTarget] = useState<CaptureSource>("window");
  const [starting, startCapture] = useState(false);
  const [captureError, showCaptureError] = useState("");
  const [quality, setQuality] =
    useState<keyof typeof broadcastModes>("720p 30");
  const [sound, setSound] = useState(true),
    [mic, setMic] = useState(false);
  const [source, setSource] = useState<Capture>();
  const [overlayMode, overlaySelect] = useState("off");
  const [overlayBusy, overlayChanging] = useState(false);
  const [floatOn, floatToggle] = useState(true);
  const [floating, setFloating] = useState<
    { id: string; name: string; text: string; cheer: boolean }[]
  >([]);
  const [allowInk, allowDrawing] = useState(true);
  function floatMessage(name: string, text: string, cheer = false) {
    const id = crypto.randomUUID();
    setFloating((old) => [...old.slice(-3), { id, name, text, cheer }]);
    setTimeout(
      () => setFloating((old) => old.filter((item) => item.id !== id)),
      6000,
    );
  }

  const [pinSeconds, countPin] = useState(0);
  const pinAttempt = useRef(0);
  const [overlayVisible, markOverlay] = useState(false);
  function overlayRequest(mode: string, track: MediaStreamTrack, id: string) {
    const settings = track.getSettings();
    return cloudRequest(
      107,
      {},
      {
        streamId: id,
        mode,
        ratio: (settings.width || 16) / (settings.height || 9),
      },
      {},
      undefined,
    );
  }
  async function changeOverlay(mode: string) {
    if (!source || overlayBusy || !streamId) return;
    const track = source.stream.getVideoTracks()[0];
    const attempt = ++pinAttempt.current;
    overlayChanging(true);
    try {
      if (mode === "window" || mode === "browser") {
        for (let n = 4; n > 0; n--) {
          countPin(n);
          await new Promise((resolve) => setTimeout(resolve, 1000));
          if (attempt !== pinAttempt.current || track.readyState === "ended")
            return;
        }
        countPin(0);
      }
      await overlayRequest(mode, track, streamId);
      if (attempt !== pinAttempt.current) return;
      overlaySelect(mode);
      markOverlay(false);
      say(
        mode === "off"
          ? "플로팅을 껐어요."
          : "공유 대상에 연결했어요. 그 화면을 열면 그림과 댓글이 보입니다.",
      );
    } catch (e) {
      overlaySelect("off");
      const reason = (e as Error).message;
      say(
        reason === "CHOOSE_TARGET"
          ? "공유한 게임 창이나 탭을 앞으로 가져온 뒤 다시 시도해 주세요."
          : reason === "NOT_PUBLISHER"
            ? "방송이 LIVE 상태가 된 뒤 다시 켜 주세요."
            : "PC 플로팅을 열 수 없어요. Windows 로컬 서버를 확인해 주세요.",
      );
    } finally {
      if (attempt === pinAttempt.current) {
        countPin(0);
        overlayChanging(false);
      }
    }
  }
  const watching = useRef(""),
    busy = useRef(false);
  const video = useRef<HTMLVideoElement>(null),
    stop = useRef<() => void>(() => {}),
    wire = useRef<ReturnType<typeof realtime> | null>(null),
    paint = useRef<(x: InkEvent) => void>(() => {});
  const listen = useCallback((f: (x: InkEvent) => void) => {
    paint.current = f;
    return () => {
      paint.current = () => {};
    };
  }, []);
  const [selected, selectStream] = useState(""),
    [grid, setGrid] = useState(true);
  const [results, searchResults] = useState<Data[]>([]),
    [sent, setSent] = useState<string[]>([]);
  const [title, setTitle] = useState(""),
    [gameName, setGameName] = useState("");
  const currentId = useRef("");
  const [context, menu] = useState<{
    kind: "room" | "friend";
    item: Data;
    left: number;
    top: number;
  }>();
  const [prefs, savePrefs] = useState<Prefs>({});
  useEffect(() => {
    menu(undefined);
    if (!uid) return;
    try {
      savePrefs(JSON.parse(localStorage.getItem("roomPrefs." + uid) || "{}"));
    } catch {
      savePrefs({});
    }
  }, [me?.user.userId]);
  function toggleRoom(id: string, k: "pin" | "mute") {
    const next = { ...prefs, [id]: { ...prefs[id], [k]: !prefs[id]?.[k] } };
    localStorage.setItem("roomPrefs." + uid, JSON.stringify(next));
    savePrefs(next);
    menu(undefined);
  }
  const [ending, setEnding] = useState(false);
  const uid = me?.user.userId,
    r = room?.roomId,
    c = room?.conversationId,
    l = live?.liveId,
    streams: Data[] = live?.streams ?? [],
    mine = streams.find((s) => s.publisher.userId === uid),
    primary =
      mine ??
      streams.find((s) => s.streamId === selected) ??
      streams.find((s) => s.state === "live") ??
      streams[0],
    streamId = primary?.streamId,
    host = !!mine || (!streams.length && live?.publisher.userId === uid),
    owner = room?.ownerId === uid;
  const [reads, setReads] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!source || !streamId || overlayMode === "off") return;
    let cancelled = false,
      timer = 0;
    const track = source.stream.getVideoTracks()[0];
    async function check() {
      try {
        const state = await overlayRequest("status", track, streamId);
        if (cancelled) return;
        if (!state.enabled) {
          overlaySelect("off");
          say("플로팅이 종료됐어요. 필요하면 다시 연결해 주세요.");
          return;
        }
        markOverlay(!!state.visible);
      } catch {
        if (!cancelled) markOverlay(false);
      }
      if (!cancelled) timer = window.setTimeout(check, 4500);
    }
    void check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [overlayMode, source, streamId]);
  const [broadcast,setBroadcast]=useState<Data>();
  const [expanded,expand]=useState(false);
  useEffect(()=>{
    setBroadcast(undefined);expand(false);
    if(!cloud||!streamId||!import.meta.env.VITE_DIRECT)return;
    let active=true;
    const refreshClips=()=>void cloudRequest(115,{streamId,liveId:l},undefined,{},undefined)
      .then(x=>{if(active)setBroadcast({...x,streamId})}).catch(()=>{});
    refreshClips();
    window.addEventListener("plyt:posted",refreshClips);
    return ()=>{active=false;window.removeEventListener("plyt:posted",refreshClips)};
  },[streamId]);
  const currentBroadcast=broadcast?.streamId===streamId?broadcast:undefined;
  const creatorUrl = currentBroadcast?.creatorUrl ?? home.creatorLinks?.[primary?.publisher.userId];
  const wheelAt = useRef(0);
  const editRequest = useRef(0);
  useEffect(() => {
    return () => {
      editRequest.current++;
    };
  }, [l, streamId]);
  const R = { roomId: r },
    L = { liveId: l, streamId },
    C = { conversationId: c },
    H = { clipId: clip?.clip?.clipId };
  const tabs: Record<string, number> = {
    홈: 75,
    최신: 66,
    팔로잉: 11,
    "내 클립": 58,
    대화방: 10,
    친구: 75,
    DM: 29,
    알림: 12,
    "삭제한 방": 20,
  };
  const [authorizing, authorize] = useState(false);
  function oauthButton(provider: string, intent = "login") {
    const name = provider === "google" ? "Google" : "카카오";
    const label =
      name +
      " " +
      (
        { login: "로그인", link: "연결", unlink: "연결 해제" } as Record<
          string,
          string
        >
      )[intent];
    return (
      <button
        key={provider}
        disabled={authorizing}
        onClick={() =>
          run(async () => {
            if (
              intent === "unlink" &&
              !(await ask(
                name +
                  " 연결을 해제하면 다른 기기의 로그인도 종료돼요. 계속할까요?",
              ))
            )
              return;
            authorize(true);
            try {
              const { authorizationUrl, state } = await api(
                3,
                { provider, intent },
                { returnPath: "/v1" },
              );
              sessionStorage.setItem(
                "plyt.oauth",
                JSON.stringify({
                  state,
                  provider,
                  intent,
                  fragment: fragment.toString(),
                }),
              );
              location.assign(authorizationUrl);
            } catch (e) {
              authorize(false);
              throw e;
            }
          })
        }
      >
        {intent === "login" ? (
          provider === "google" ? (
            <>
              <img width="23" src="/design/Logo-3.svg" alt="" />
              Sign up with Google
            </>
          ) : (
            <>
              <img width="18" src="/design/-0.svg" alt="" />
              카카오 로그인
            </>
          )
        ) : (
          label
        )}
      </button>
    );
  }
  useEffect(() => {
    const reset = () => authorize(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  function fail(e: any) {
    const messages: Record<string, string> = {
      INVALID_INVITE: "만료된 초대 링크예요. 친구에게 새 링크를 요청해 주세요.",
      INVITE_EXPIRED: "만료된 초대 링크예요. 친구에게 새 링크를 요청해 주세요.",
      ROOM_FULL: "방이 가득 찼어요. 자리가 나면 다시 참여할 수 있어요.",
      ALREADY_MEMBER: "이미 함께 있는 친구예요.",
      ALREADY_REPORTED: "이미 신고한 계정이에요.",
      ROOM_NOT_FOUND:
        "들어갈 수 없는 방이에요. 방이 삭제되었거나 초대가 취소됐어요.",
    };
    if (messages[e.message]) {
      void promptAction("안내", messages[e.message]);
      return;
    }
    if (!navigator.onLine || e.message === "Failed to fetch") {
      void promptAction(
        "인터넷 연결을 확인해 주세요",
        "연결되면 다시 불러올 수 있어요.",
        "다시 시도",
      ).then((ok) => {
        if (ok && uid) run(() => refresh());
      });
      return;
    }
    say(problem[e.message] || e.message || "연결 실패");
  }
  function run(fn: () => Promise<any>) {
    say("");
    void fn().catch(fail);
  }
  const btn = (label: string, fn: () => Promise<any>) => (
    <button onClick={() => run(fn)}>{label}</button>
  );
  function form(
    label: string,
    fields: string[],
    fn: (b: Data) => Promise<any>,
    defaults: Data = {},
  ) {
    return (
      <form
        key={label}
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          const b: Data = Object.fromEntries(new FormData(f));
          const isDM = label === "전송" && room?.peer;
          if (isDM) b.clientEventId = crypto.randomUUID();
          const attempt = roomAttempt.current;
          const submit = async () => {
            try {
              await fn(b);
              if (!isDM || (attempt === roomAttempt.current && new FormData(f).get("text") === b.text)) f.reset();
            } catch (error) {
              if (!isDM) throw error;
              if (attempt !== roomAttempt.current) return;
              if (["FORBIDDEN", "NOT_FOUND", "BLOCKED"].includes((error as Error).message)) {
                showSocialError("지금은 이 사용자와 대화할 수 없어요.");
                return;
              }
              setRetryDM(() => () => {
                setRetryDM(undefined);
                run(submit);
              });
            }
          };
          run(submit);
        }}
      >
        {fields.map((field) => {
          const [name, title] = field.split("|");
          return (
            <input
              key={field}
              name={name}
              aria-label={title}
              placeholder={title}
              defaultValue={defaults[name]}
              required
              type={
                name === "password"
                  ? "password"
                  : name === "email"
                    ? "email"
                    : name.endsWith("Ms")
                      ? "number"
                      : "text"
              }
            />
          );
        })}
        {label === "전송" && room?.peer && <EmojiPicker />}
        {label === "전송" && !room?.peer && (
          <>
            <button
              type="button"
              className="smile"
              aria-label="이모지"
              onClick={() => showEmoji(!emoji)}
            >
              <img width="20" src="/design/IconSmile-53.svg" alt="" />
            </button>
            {emoji && (
              <div className="emojiList">
                {[
                  "😀",
                  "😂",
                  "🥲",
                  "😎",
                  "😍",
                  "👍",
                  "👏",
                  "🔥",
                  "❤️",
                  "🎮",
                ].map((icon) => (
                  <button
                    type="button"
                    key={icon}
                    onClick={(e) => {
                      const input = e.currentTarget.form!.elements.namedItem(
                        "text",
                      ) as HTMLInputElement;
                      input.setRangeText(
                        icon,
                        input.selectionStart ?? input.value.length,
                        input.selectionEnd ?? input.value.length,
                        "end",
                      );
                      input.focus();
                      showEmoji(false);
                    }}
                  >
                    {icon}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        <button aria-label={label}>
          {label === "검색" ? (
            <img width="20" alt="" src="/design/IconSearch-17.svg" />
          ) : label === "전송" ? (
            <img src="/design/IconSend-54.svg" width="22" alt="" />
          ) : (
            label
          )}
        </button>
      </form>
    );
  }
  const [emoji, showEmoji] = useState(false);
  const [panel, setPanel] = useState("");
  const [tab, setTab] = useState("");
  const touchY = useRef(0);
  const [short, setShort] = useState(false);
  const [shortComments, discuss] = useState(false);
  const [popularClips, setPopularClips] = useState<Data[]>([]);
  const shortPage = useRef({ cursor: "", sort: "popular", loading: false });
  const [suggested, suggestions] = useState<Data[]>([]);
  const [authorInfo, about] = useState<Data>();
  const [friendToInvite, preselect] = useState<string>();
  const [newRoomGame, queueGame] = useState("");
  const [selectedFriends, chooseFriends] = useState<string[]>([]);
  const [notice, setNotice] = useState(true);
  const [sort, sortBy] = useState("popular");
  const [mobileQuery, showQuery] = useState(false);
  const historyBox = useRef<HTMLDivElement>(null);
  const [publishDialog, setPublishDialog] = useState(false);
  function publishPanel(show: boolean) {
    if (starting && !show) return;
    showCaptureError("");
    setPublishDialog(show);
  }
  const [endDialog, askEnd] = useState(false);
  const finishAction = useRef<() => Promise<void>>(async () => {});
  const [friends, setFriends] = useState<Data[]>([]);
  const [drawingMenu, setDrawingMenu] = useState(false);
  useEffect(() => {
    setFloating([]);
    setDrawingMenu(false);
    overlaySelect("off");
    countPin(0);
    overlayChanging(false);
    markOverlay(false);
    return () => {
      pinAttempt.current++;
    };
  }, [source?.stream, selected]);
  const [targetId, targetStream] = useState("");
  const [interaction, setInteraction] = useState("");
  useEffect(() => {
    setFloating([]);
    targetStream("");
    setDrawingMenu(false);
    setInteraction("");
  }, [streamId]);
  const [recovery, recover] = useState(false);
  const [awaitingPanel, afterEnter] = useState("");
  const [pendingGame, chooseGame] = useState("");
  const [previewRoom, previewInvite] = useState<Data>();
  useEffect(() => {
    if (!awaitingPanel || !r) return;
    setPanel(awaitingPanel);
    afterEnter("");
  }, [awaitingPanel, r]);
  const [popup, pop] = useState("");
  const autoWatch = useRef("");
  const requestNo = useRef(0);
  const viewingFeed = ["최신", "팔로잉", "내 클립"].includes(view);
  const visit = (x: Data, isShort = false) => {
    setShort(isShort);
    discuss(false);
    run(() => open(x));
  };
  const detail = (x: Data) =>
    run(async () => {
      const [a, b] = await Promise.all([
        api(78, x),
        x.userId === uid ? api(58) : api(79, x),
      ]);
      showClips(b.items);
      play(undefined);
      pop("");
      setTab("");
      setProfile(a);
    });
  useEffect(() => {
    toggleAuthor(false);
  }, [clip?.clip.clipId]);
  useEffect(() => {
    if (!missionMark) return;
    const timer = setTimeout(() => markMission(""), 3000);
    return () => clearTimeout(timer);
  }, [missionMark]);
  const firstShort = () =>
    suggested.length ? visit(suggested[0], true) : jump("최신");
  const following = async (x: Data, yes: boolean) => {
    await api(72, x, { following: yes });
    about(await api(78, x));
    await refresh();
  };
  useEffect(() => {
    if (uid) {
      setNotice(localStorage.getItem("notice." + uid) !== "off");
      const refreshPopular=()=>api(66, {}, undefined, { sort: "popular" })
        .then((x) => {
          setPopularClips(x.items);
          shortPage.current = {
            cursor: x.nextCursor,
            sort: "popular",
            loading: false,
          };
          suggestions(x.items);
        })
        .catch(fail);
      void refreshPopular();
      window.addEventListener("plyt:posted",refreshPopular);
      return ()=>window.removeEventListener("plyt:posted",refreshPopular);
    }
  }, [uid]);
  useEffect(() => {
    if (!clip) setShort(false);
    else if (uid)
      api(78, clip.clip.author)
        .then(about)
        .catch(() => about(undefined));
  }, [clip?.clip.clipId, uid]);
  useEffect(() => {
    setPanel("");
    publishPanel(false);
    askEnd(false);
  }, [c, l]);
  useEffect(() => {
    if (!c || !chat.length || view !== "홈") return;
    const box = historyBox.current;
    if (box) box.scrollTop = box.scrollHeight;
    const lastMessage = chat.at(-1)!;
    if (lastMessage.conversationId === c)
      setHome((h) => ({
        ...h,
        recentRooms: h.recentRooms?.map((x: Data) =>
          x.conversationId === c
            ? { ...x, lastMessage: lastMessage.text || "클립", unreadCount: 0 }
            : x,
        ),
      }));
    const last = chat[chat.length - 1];
    if (last.conversationId === c)
      void api(33, C, { lastReadSeq: last.seq }).catch(fail);
  }, [chat, c, view]);
  useEffect(() => {
    if (popup === "방") chooseFriends(friendToInvite ? [friendToInvite] : []);
    else {
      preselect(undefined);
      queueGame("");
    }
  }, [popup, friendToInvite]);
  async function logout() {
    if (
      !(await ask(
        source
          ? "화면 공유를 종료하고 로그아웃할까요?"
          : "이 기기에서 로그아웃할까요?",
      ))
    )
      return;
    if (source && l && streamId)
      await api(87, { liveId: l, streamId }).catch(() => {});
    leave();
    wire.current?.stop();
    try {
      await api(6);
      location.replace("/v1");
    } catch (e) {
      fail(e);
      location.reload();
    }
  }
  const openFriendInvite = () => run(async () => inviteFriend((await api(76)).url));
  function jump(t: string) {
    showQuery(false);
    setRetryDM(undefined);
    setPanel("");
    setTab("");
    play(undefined);
    showPeople([]);
    pop("");
    setProfile(undefined);
    searchResults([]);
    if (view !== t) {
      requestNo.current++;
      list([]);
      more("");
    }
    go(t);
    if (t === view) run(() => refresh());
  }
  async function refresh(cursor = "") {
    if (!uid) return;
    const seq = ++requestNo.current;
    const friendsPage = api(75);
    const [f, a, b, unread] = await Promise.all([
      friendsPage,
      api(8, {}, undefined, { layout: "desktop" }),
      view === "홈" || view === "공식 봇" || (view === "친구" && !cursor)
        ? friendsPage
        : api(tabs[view], {}, undefined, {
            ...(view === "최신" ? { sort } : {}),
            ...(view === "알림" ? { unreadOnly: true } : {}),
            ...(cursor ? { cursor } : {}),
          }),
      cloud && notice && view !== "알림"
        ? api(tabs.알림, {}, undefined, { unreadOnly: true, limit: 50 }).catch(() => null)
        : null,
    ]);
    if (seq !== requestNo.current) return;
    setFriends([...f.items].sort((a,b) => friendRank(a) - friendRank(b)));
    setHome({
      ...a,
      liveRooms: {
        ...Object.fromEntries((a.recentRooms ?? [])
          .filter((room: Data) => room.roomId && room.title && !room.peer)
          .map((room: Data) => [room.roomId, room.title])),
        ...a.liveRooms,
      },
      unreadCount: a.unreadCount ?? (view === "알림" ? b : unread)?.items?.length ?? 0,
      recentRooms: a.recentRooms ?? [],
    });
    if (view === "최신" && !cursor) {
      shortPage.current = { cursor: b.nextCursor, sort, loading: false };
      suggestions(b.items);
    }
    const visible =
      view === "알림" ? b.items.filter((item: Data) => !item.readAt) : b.items;
    list((old) => {
      const items = cursor ? [...old, ...visible] : [...visible];
      return view === "친구" ? items.sort((a,b) => friendRank(a) - friendRank(b)) : items;
    });
    more(b.nextCursor);
  }
  const roomAttempt = useRef(0);
  function leave() {
    roomAttempt.current++;
    setRetryDM(undefined);
    autoWatch.current = "";
    watching.current = "";
    selectStream("");
    setGrid(true);
    setSent([]);
    issued(undefined);
    showEmoji(false);
    setPanel("");
    currentId.current = "";
    stop.current();
    stop.current = () => {};
    connecting(false);
    setReplay(false);
    setLive(undefined);
    setEdit(undefined);
    setChat([]);
    setReads({});
    setMembers([]);
    setMissions([]);
    setRoom(undefined);
  }
  async function startDM(user: Data) {
    try {
      await enter(await api(30, {}, { userId: user.userId }));
    } catch (error) {
      if (["FORBIDDEN", "NOT_FOUND", "BLOCKED", "NOT_FRIENDS"].includes((error as Error).message)) {
        showSocialError("지금은 이 사용자와 대화할 수 없어요.");
      } else throw error;
    }
  }
  function watch(x: Data, sid: string) {
    run(async () => {
      const current = await api(15, x);
      if (!current.liveId) {
        await promptAction("라이브가 끝났어요", "지금은 볼 수 없어요.");
        return;
      }
      const snapshot = await api(35, current);
      if (
        !snapshot.streams?.some(
          (s: Data) => s.streamId === sid && s.state === "live",
        )
      ) {
        await promptAction("라이브가 끝났어요", "지금은 볼 수 없어요.");
        return;
      }
      await enter(current);
      autoWatch.current = sid;
      selectStream(sid);
      setLive((old) => old && { ...old });
    });
  }
  useEffect(() => {
    if (
      live &&
      autoWatch.current &&
      !connected &&
      !busy.current &&
      live.streams?.some((s: Data) => s.streamId === autoWatch.current)
    ) {
      const id = autoWatch.current;
      autoWatch.current = "";
      run(() => connect(live, false, id));
    }
  }, [live, streamId, connected]);
  async function enter(x: Data) {
    pop("");
    setProfile(undefined);
    searchResults([]);
    go("홈");
    leave();
    setLink("");
    play(undefined);
    const attempt = roomAttempt.current;
    setRoom(x);
    if (x.roomId) {
      const [people, a] = await Promise.all([api(22, x), api(15, x)]);
      if (attempt !== roomAttempt.current) return;
      setMembers(people.items);
      setRoom(a);
      if (a.liveId) {
        const snapshot = await api(35, a);
        if (attempt !== roomAttempt.current) return;
        setLive(snapshot);
      }
    }
    const page = await api(31, x);
    if (attempt !== roomAttempt.current) return;
    setChat(page.items);
    setReads((old) => mergeReads(old, page.readers ?? []));
    if (x.roomId) {
      const id = x.roomId;
      const next = {
        ...prefs,
        [id]: { ...prefs[id], visits: (prefs[id]?.visits ?? 0) + 1 },
      };
      savePrefs(next);
      localStorage.setItem("roomPrefs." + uid, JSON.stringify(next));
    }
  }
  async function open(x: Data) {
    setProfile(undefined);
    pop("");
    const a = await api(67, x);
    play((old) =>
      old && old.clip.clipId === a.clip.clipId
        ? { ...a, playbackUrl: old.playbackUrl, shareId: old.shareId }
        : a,
    );
    setComments((await api(69, x)).items);
  }
  const [onboarding, setup] = useState(false);
  async function account(data: Data) {
    setup(!!data.needsProfile);
    if (data.needsProfile) return;
    setMe(data);
    if (fragment.has("clip")) {
      const k = fragment.get("clip");
      fragment.delete("clip");
      await open({ clipId: k });
    }
    if (fragment.has("profile")) {
      detail({ userId: fragment.get("profile") });
      fragment.delete("profile");
    }
    setPlan((await api(65)).plan);
    if (!fragment.has("invite") && sessionStorage.getItem("plyt.join"))
      fragment.set("invite", sessionStorage.getItem("plyt.join")!);
    if (fragment.has("invite")) {
      const token = fragment.get("invite");
      if (sessionStorage.getItem("plyt.join") === token) {
        sessionStorage.removeItem("plyt.join");
        fragment.delete("invite");
        await enter(await api(25, {}, { token }));
        return;
      }
      const preview = await api(83, {}, { token });
      if (preview.roomId) {
        const existing = (await api(10)).items.find(
          (x: Data) => x.roomId === preview.roomId,
        );
        if (existing) {
          fragment.delete("invite");
          await enter(existing);
          return;
        }
      }
      previewInvite({ ...preview, token });
      fragment.delete("invite");
    }
    if (fragment.has("friend")) {
      addFriend(
        location.origin +
          "/#friend=" +
          encodeURIComponent(fragment.get("friend")!),
      );
      fragment.delete("friend");
    }
  }
  useEffect(() => {
    const handleFriendLink = () => {
      const token = new URLSearchParams(location.hash.slice(1)).get("friend");
      if (!token) return;
      if (uid) addFriend(location.href);
      else fragment.set("friend", token);
      history.replaceState(null, "", "/v1");
    };
    window.addEventListener("hashchange", handleFriendLink);
    return () => window.removeEventListener("hashchange", handleFriendLink);
  }, [uid]);
  useEffect(() => {
    history.replaceState(null, "", "/v1");
    run(async () => {
      try {
        if (cloud && oauth.has("code")) {
          const result = await api(4, {}, { code: oauth.get("code") });
          const flow = JSON.parse(
            sessionStorage.getItem("plyt.oauth") || "null",
          );
          sessionStorage.removeItem("plyt.oauth");
          if (flow?.fragment)
            new URLSearchParams(flow.fragment).forEach((value, key) =>
              fragment.set(key, value),
            );
          if (oauth.get("recovery") === "1") {
            recover(true);
            return;
          }
          await account(result.me);
          return;
        }
        if (callback) {
          const flow = JSON.parse(
            sessionStorage.getItem("plyt.oauth") || "null",
          );
          if (
            !flow ||
            flow.provider !== callback ||
            flow.state !== oauth.get("state")
          )
            throw Error("OAUTH_FAILED");
          sessionStorage.removeItem("plyt.oauth");
          try {
            if (oauth.has("error"))
              throw Error(
                oauth.get("error") === "access_denied"
                  ? "인증을 취소했어요."
                  : "OAUTH_FAILED",
              );
            if (!oauth.get("code")) throw Error("OAUTH_FAILED");
            const result = await api(
              4,
              { provider: callback },
              { code: oauth.get("code"), state: flow.state },
            );
            new URLSearchParams(flow.fragment).forEach((val, k) =>
              fragment.set(k, val),
            );
            await account(result.me);
            if (flow.intent !== "login")
              say(
                flow.intent === "link"
                  ? "소셜 계정을 연결했어요."
                  : "소셜 계정 연결을 해제했어요.",
              );
            if (fragment.has("share"))
              play(await api(64, {}, { token: fragment.get("share") }));
            return;
          } catch (error) {
            if (flow.intent !== "login") {
              try {
                await api(5);
                await account(await api(7));
              } catch {}
            }
            throw error;
          }
        }
        if (fragment.has("share"))
          play(await api(64, {}, { token: fragment.get("share") }));
        try {
          await api(5);
        } catch {
          const token = fragment.get("invite");
          if (token) {
            try {
              previewInvite({ ...(await api(83, {}, { token })), token });
            } catch (error) {
              if (
                ["INVALID_INVITE", "INVITE_EXPIRED"].includes(
                  (error as Error).message,
                )
              ) {
                fragment.delete("invite");
                fail(error);
                return;
              }
              previewInvite({ title: "초대받은 대화방", token });
            }
          }
          return;
        }
        await account(await api(7));
      } finally {
        start(true);
      }
    });
    return () => stop.current();
  }, []);
  useEffect(() => {
    if (uid) {
      list([]);
      run(() => refresh());
    }
  }, [uid, view, sort]);
  useEffect(() => {
    if (!uid) return;
    let disposed = false;
    let serial = 0,
      refreshTimer = 0;
    const sync = async () => {
      if (!r) return;
      const request = ++serial;
      const detail = await api(15, R);
      const fresh = detail.liveId ? await api(35, detail) : undefined;
      if (disposed || serial !== request) return;
      if (!fresh || fresh.state === "ended") {
        if (l && !busy.current) {
          stop.current();
          currentId.current = "";
          connecting(false);
          setReplay(false);
          setEdit(undefined);
          setLive(undefined);
        }
      } else
        setLive((old) =>
          old?.liveId === fresh.liveId && old?.revision > fresh.revision
            ? old
            : fresh,
        );
    };
    const socket = realtime(
      { personal: uid, conversation: c, live: l },
      ({ type, payload: p }) => {
        if (type === "file.deleted" && p.conversationId === c)
          removeFile(p.fileId);
        if (type === "room.deleted" && p.roomId === r) {
          leave();
          void promptAction("삭제된 대화방이에요", "홈으로 이동할게요.");
        }
        if (type === "room.member" && p.roomId === r) {
          if (p.userId === uid && ["kick", "leave"].includes(p.action)) leave();
          else
            run(async () => {
              setMembers((await api(22, R)).items);
              setRoom(await api(15, R));
            });
        }
        if (type === "subscription.ready" && p.topic === "conversation")
          run(async () => {
            if (r) await sync();
            if (disposed) return;
            const page = await api(31, C);
            if (disposed) return;
            setReads((old) => mergeReads(old, page.readers ?? []));
            const rows = page.items;
            setChat((old) =>
              [
                ...new Map(
                  [...rows, ...old].map((m: Data) => [m.messageId, m]),
                ).values(),
              ].sort((a, b) => a.seq - b.seq),
            );
          });
        if (
          type === "conversation.read" &&
          p.conversationId === c &&
          p.userId !== uid
        )
          setReads((old) =>
            mergeReads(old, [{ userId: p.userId, lastReadSeq: p.lastReadSeq }]),
          );
        if (
          type === "message.created" &&
          p.kind === "text" &&
          (!p.liveId || p.liveId === l) &&
          currentId.current &&
          p.conversationId === c
        )
          floatMessage(p.author?.name ?? "친구", p.text);
        if (type === "message.created")
          setChat((old) =>
            old.some((m) => m.messageId === p.messageId) ? old : [...old, p],
          );
        if (type === "live.viewers" && Number.isInteger(p.count)) {
          setLive(old=>old && old.liveId===p.liveId ? {...old,viewerCount:p.count} : old);
        }
        if (type === "live.changed" && p.roomId === r) {
          serial++;
          const watch = p.streams?.find(
            (s: Data) => s.streamId === currentId.current,
          );
          if (currentId.current && !watch && p.streams && !busy.current) {
            stop.current();
            watching.current = "";
            currentId.current = "";
            connecting(false);
            setReplay(false);
            setEdit(undefined);
            selectStream("");
          }
          if (
            (watch?.state ?? p.state) === "reconnecting" &&
            watching.current === p.liveId
          ) {
            stop.current();
            connecting(false);
            setReplay(false);
            watching.current = p.liveId;
          }
          if (
            (watch?.state ?? p.state) === "live" &&
            watching.current === p.liveId &&
            !video.current?.srcObject &&
            !busy.current
          )
            run(() => connect(p, false, currentId.current));
          if (p.state === "ended") {
            stop.current();
            connecting(false);
            setReplay(false);
            setLive(undefined);
            setEdit(undefined);
          } else
            setLive((old) =>
              old?.liveId === p.liveId && old?.revision > p.revision ? old : p,
            );
        }
        if (type === "notification.created" || type === "live.changed") {
          clearTimeout(refreshTimer);
          refreshTimer = window.setTimeout(() => run(() => refresh()), 450);
        }
        if (type === "mission.changed")
          setMissions((old) => [
            p,
            ...old.filter((x) => x.missionId !== p.missionId),
          ]);
        if (p.streamId && p.streamId !== currentId.current) return;
        if (type === "drawing.settings")
          setLive((x) => ({
            ...x,
            drawingEnabled: p.enabled,
            streams: x?.streams?.map((s: Data) =>
              s.streamId === p.streamId
                ? { ...s, drawingEnabled: p.enabled }
                : s,
            ),
          }));
        if (type === "drawing.created") {
          if (p.authorId !== uid)
            paint.current({
              stroke: {
                id: p.strokeId,
                points: p.points,
                color: p.color,
                width: p.width,
              },
            });
          setTimeout(
            () => {
              if (currentId.current === p.streamId)
                paint.current({ remove: p.strokeId });
            },
            Math.max(0, Date.parse(p.expiresAt) - Date.now()),
          );
        }
        if (type === "drawing.removed") paint.current({ remove: p.strokeId });
        if (type === "drawing.cleared") paint.current({ clear: true });
        if (
          (type === "cheer.created" || type === "effect.play") &&
          p.assetUrl
        ) {
          showReaction(p.assetUrl);
          setTimeout(() => showReaction(""), 3000);
        }
        if (type === "effect.play" && !p.assetUrl) markMission(p.result);
        if (type === "effect.play" && p.effect !== "custom")
          paint.current({
            effect: p.effect === "ink" ? "먹물" : "돌",
            at: { x: 0.5, y: 0.5 },
          });
        if (type === "cheer.created")
          floatMessage(
            p.sender?.name ?? "친구",
            p.message || "응원합니다!",
            true,
          );
        if (type === "clip.job")
          setJob((old) => (old?.jobId === p.jobId ? p : old));
        if (type === "error") say(p.message);
      },
    );
    wire.current = socket;
    return () => {
      disposed = true;
      clearTimeout(refreshTimer);
      socket.stop();
    };
  }, [uid, c, l, view, sort]);
  useEffect(() => {
    if (!r || !owner) return;
    let active = true;
    api(85, R)
      .then((x) => {
        if (active) setSent(x.items.map((v: Data) => v.recipientId));
      })
      .catch(fail);
    return () => {
      active = false;
    };
  }, [r, owner, view]);
  useEffect(() => {
    if (l) run(async () => setMissions((await api(42, L)).items));
  }, [l]);
  useEffect(() => {
    if (!job) return;
    if (job.status === "ready") {
      say("내 클립에 저장했어요");
      list([]);
      go("내 클립");
      run(() => refresh());
      return;
    }
    if (job.status === "failed") {
      say("영상 처리 실패");
      return;
    }
    const t = setTimeout(
      () =>
        run(async () => {
          const result = await api(56, job).catch(() => ({ ...job }));
          setJob((old) => (old === job ? result : old));
        }),
      1200,
    );
    return () => clearTimeout(t);
  }, [job]);
  async function connect(
    existing: Data | undefined,
    publish: boolean,
    chosen = streamId,
  ) {
    if (busy.current) return;
    busy.current = true;
    let input: Capture | undefined;
    let created: Data | undefined;
    const element = video.current!;
    try {
      if (publish) input = await captureGame(sound, mic, quality, target);
      if (!element.isConnected) {
        input?.close();
        return;
      }
      const meta = {
        ...(title.trim() ? { title: title.trim() } : {}),
        ...(gameName.trim() ? { gameName: gameName.trim() } : {}),
      };
      let x: Data;
      if (!existing) {
        x = await api(34, R, meta);
        chosen = x.streams[0].streamId;
        created = { liveId: x.liveId, streamId: chosen };
      } else if (publish && !host) {
        created = await api(86, existing, meta);
        chosen = created!.streamId;
        x = await api(35, existing);
      } else if (!publish) {
        x = await api(35, existing);
        if (
          !x.streams.some(
            (s: Data) => s.streamId === chosen && s.state === "live",
          )
        ) {
          chosen = x.streams.find((s: Data) => s.state === "live")?.streamId;
          if (!chosen) throw Error("현재 시청 가능한 송출이 없어요.");
        }
      } else x = existing;
      if (!element.isConnected) throw Error("방이 변경됐어요.");
      stop.current();
      if (!publish) watching.current = x.liveId;
      connecting(false);
      setReplay(false);
      currentId.current = chosen;
      selectStream(chosen);
      setLive(x);
      const subscribe = () =>
        rtc(
          x.liveId,
          publish,
          element,
          input?.stream,
          () => {
            stop.current();
            connecting(false);
            setReplay(false);
            if (!publish && chosen === currentId.current)
              watching.current = x.liveId;
            else say("연결이 끊겼어요. 다시 연결해 주세요.");
          },
          chosen,
          false,
          created ? allowInk : undefined,
        );
      let close;
      try {
        close = await subscribe();
      } catch (err) {
        if (
          publish ||
          !(err instanceof Error) ||
          ![
            "STATE_CONFLICT",
            "LIVE_ENDED",
            "STREAM_REQUIRED",
            "STREAM_NOT_FOUND",
          ].includes(err.message)
        )
          throw err;
        const fresh = await api(35, x);
        if (watching.current !== x.liveId || !element.isConnected) throw err;
        const remaining = fresh.streams.find(
          (s: Data) => s.state === "live" && s.streamId !== chosen,
        );
        if (!remaining) throw err;
        chosen = remaining.streamId;
        selectStream(chosen);
        currentId.current = chosen;
        setLive(fresh);
        close = await subscribe();
      }
      if (
        !element.isConnected ||
        input?.stream.getVideoTracks()[0].readyState === "ended"
      ) {
        close();
        throw Error("화면 공유가 종료됐어요.");
      }
      watching.current = publish ? "" : x.liveId;
      setSource(input);
      stop.current = () => {
        watching.current = "";
        if (input) input.stream.getVideoTracks()[0].onended = null;
        input?.close();
        setSource(undefined);
        close();
      };
      const stopThis = stop.current;
      connecting(true);
      if (cloud && !publish) {
        void api(35, x).then(fresh => {
          if (stop.current === stopThis)
            setLive(old => old && old.liveId===fresh.liveId ? {...old, viewerCount:fresh.viewerCount} : old);
        }).catch(()=>{});
      }
      if (input)
        input.stream.getVideoTracks()[0].onended = () => {
          if (currentId.current !== chosen || stop.current !== stopThis) return;
          stop.current();
          connecting(false);
          setReplay(false);
          run(() => api(87, { ...x, streamId: chosen }));
        };
    } catch (e) {
      input?.close();
      if (created) await api(87, created).catch(() => {});
      throw e;
    } finally {
      busy.current = false;
    }
  }
  useEffect(() => {
    if (!l || !r || host || connected) return;
    let attempts = 0;
    const timer = window.setInterval(async () => {
      if (
        watching.current !== l ||
        busy.current ||
        video.current?.srcObject ||
        attempts >= 8
      )
        return;
      const sid = currentId.current;
      try {
        const fresh = await api(35, { liveId: l });
        if (busy.current || watching.current !== l || sid !== currentId.current)
          return;
        if (fresh.state === "ended" || !fresh.streams.length) {
          watching.current = "";
          return;
        }
        if (fresh.streams.some((x: Data) => x.state === "live")) {
          attempts++;
          await connect(fresh, false, sid);
        }
      } catch {
        if (attempts >= 8)
          say("재연결하지 못했어요. 시청하기를 다시 눌러 주세요.");
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [l, r, host, connected]);
  const ink = (a: InkEvent) => {
    if (a.stroke)
      wire.current?.send("drawing.stroke", {
        ...L,
        strokeId: a.stroke.id,
        points: a.stroke.points,
        color: a.stroke.color,
        width: a.stroke.width,
      });
    if (a.remove)
      wire.current?.send("drawing.remove", { ...L, strokeId: a.remove });
    if (a.clear) wire.current?.send("drawing.clear", L);
  };
  const userButton = (a: Data) => (
    <button onClick={() => detail(a)}>{playerName(a)}</button>
  );
  const recs = suggested.filter((x) => x.clipId !== clip?.clip.clipId);
  const shortIndex = suggested.findIndex((x) => x.clipId === clip?.clip.clipId);
  const stepClip = (delta: number) => {
    const page = shortPage.current;
    if (page.loading) return;
    if (delta > 0 && shortIndex === suggested.length - 1 && page.cursor) {
      page.loading = true;
      run(async () => {
        try {
          const batch = await api(66, {}, undefined, {
            sort: page.sort,
            cursor: page.cursor,
          });
          if (page !== shortPage.current) return;
          page.cursor = batch.nextCursor;
          const extra = batch.items.filter(
            (x: Data) => !suggested.some((s) => s.clipId === x.clipId),
          );
          suggestions([...suggested, ...extra]);
          if (extra.length) visit(extra[0], true);
        } finally {
          page.loading = false;
        }
      });
      return;
    }
    if (suggested.length)
      visit(
        suggested[
          (shortIndex < 0
            ? delta > 0
              ? 0
              : suggested.length - 1
            : shortIndex + delta + suggested.length) % suggested.length
        ],
        true,
      );
  };
  const contextProps = (kind: "room" | "friend", item: Data) => ({
    "aria-haspopup": "menu" as const,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      menu({
        item,
        kind,
        left: Math.max(
          8,
          Math.min(e.clientX, innerWidth - (kind === "friend" ? 536 : 240)),
        ),
        top: Math.max(
          6,
          Math.min(e.clientY, innerHeight - (kind === "friend" ? 385 : 164)),
        ),
      });
    },
  });
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    const dismiss = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".roomTools"))
        return;
      document
        .querySelector<HTMLDetailsElement>(".roomTools[open]")
        ?.removeAttribute("open");
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]"))
        return;
      document
        .querySelector<HTMLDetailsElement>(".roomTools[open]")
        ?.removeAttribute("open");
      if (context) menu(undefined);
      if (view === "알림") jump("홈");
      showEmoji(false);
      setPanel("");
    };
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", escape);
    };
  }, [view, context]);
  const inFriends = view === "친구" || view === "공식 봇" || (view === "홈" && !!room?.peer);
  const peerFriend = room?.peer && friends.find(x => x.user.userId === room.peer.userId);
  const activeRoom = r && view === "홈" && !profile && !clip;
  const roomList: Data[] = [...(home.recentRooms ?? [])]
    .filter((x) => x.roomId)
    .sort(
      (a, b) => Number(!!prefs[b.roomId]?.pin) - Number(!!prefs[a.roomId]?.pin),
    );
  if (r && !roomList.some((x) => x.roomId === r)) roomList.unshift(room!);
  const onlineMembers = members.filter(
    (m) => m.user.userId === uid || m.online,
  );
  const liveNow = streams.filter((s) => s.state === "live");
  const showRooms = () => {
    setDrawer(false);
    jump("대화방");
  };
  useEffect(() => {
    setDrawer(false);
  }, [r, view, profile, clip]);
  useEffect(() => {
    if (!drawer) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [drawer]);
  const showRoom = (x: Data) => {
    setDrawer(false);
    if (r === x.roomId) jump("홈");
    else run(() => enter(x));
  };
  return (
    <main
      data-screen={
        room && !l
          ? "chat"
          : !room && ["홈", "알림"].includes(view)
            ? "home"
            : inFriends ? "friends" : undefined
      }
      className={uid ? "v12 wire signedwire" + (inFriends ? " socialWire" : "") : "v12 wire"}
    >
      {!uid && !previewRoom && !onboarding && <CoffeeStrip />}
      {uid && (
        <>
          <header className={mobileQuery ? "topwire queryMode" : "topwire"}>
            <button
              className="wordwire"
              onClick={() => {
                leave();
                jump("홈");
              }}
            >
              PLYT
            </button>
            {["홈", "커뮤니티", "친구", "내 클립"].map((t) => (
              <button
                key={t}
                aria-current={
                  (inFriends ? t === "친구" : view === (t === "커뮤니티" ? "최신" : t)) ? "page" : undefined
                }
                onClick={() => {
                  if (t === "홈") leave();
                  jump(t === "커뮤니티" ? "최신" : t);
                }}
              >
                {t}
              </button>
            ))}
            <div className="mobileSwitch">
              <button onClick={firstShort}>쇼츠</button>
              <button aria-pressed onClick={() => jump("홈")}>
                라이브
              </button>
            </div>
            <button
              className="mobileFind"
              aria-label="검색창"
              onClick={() => showQuery(!mobileQuery)}
            >
              <Icon name="search" />
            </button>
            <div className="searchwire">
              {form("검색", ["q|클립, 친구 검색"], async ({ q }) => {
                if (friendTarget(q) || q.includes("#friend=")) {
                  addFriend(q.trim());
                  showQuery(false);
                  searchResults([]);
                  return;
                }
                const [friends, clips] = await Promise.all(
                  ["friends", "clips"].map((type) =>
                    api(84, {}, undefined, { type, q }),
                  ),
                );
                searchResults([...friends.items, ...clips.items]);
                if (!friends.items.length && !clips.items.length)
                  say("검색 결과가 없어요.");
              })}
            </div>
            {!room && (view === "홈" || view === "알림") && <CoffeeStrip />}
            <span className="topCoffee">
              <CoffeeStrip compact />
            </span>
            <button
              aria-expanded={view === "알림"}
              aria-label="알림"
              className="bellwire"
              onClick={() => jump(view === "알림" ? "홈" : "알림")}
            >
              <img
                src="/design/Property1BellProperty2Fill-9.svg"
                width="22"
                alt=""
              />
              {notice && home.unreadCount > 0 && <em>{home.unreadCount}</em>}
            </button>
            <button aria-label="내 프로필" onClick={() => detail(me!.user)}>
              <Face x={me!.user} />
            </button>
            <button className="topLogout" onClick={logout}>
              로그아웃
            </button>
          </header>
          {drawer && (
            <button
              className="channelShade"
              aria-label="사이드바 닫기"
              onClick={() => setDrawer(false)}
            />
          )}
          <aside
            className="channels"
            aria-label="대화방 사이드바"
            data-open={drawer}
          >
            <nav className="channelRail" aria-label="내 대화방">
              <button
                title="홈"
                aria-label="홈으로"
                aria-current={!room && view === "홈" ? "page" : undefined}
                onClick={() => {
                  setDrawer(false);
                  leave();
                  jump("홈");
                }}
              >
                <Icon name="home" />
              </button>
              <hr />
              {roomList.map((x) => (
                <button
                  key={x.roomId}
                  title={x.title}
                  aria-label={x.title}
                  aria-current={
                    activeRoom && r === x.roomId ? "page" : undefined
                  }
                  {...contextProps("room", x)}
                  onClick={() => showRoom(x)}
                >
                  {x.imageUrl ? (
                    <img src={x.imageUrl} alt="" />
                  ) : (
                    Array.from(String(x.title || "방").trim())
                      .slice(0, 2)
                      .join("")
                  )}
                  {x.unreadCount > 0 &&
                    !prefs[x.roomId]?.mute &&
                    r !== x.roomId && <i aria-label="새 메시지" />}
                </button>
              ))}
              <button
                className="channelAdd"
                title="그룹 대화방 만들기"
                aria-label="그룹 대화방 만들기"
                onClick={() => {
                  setDrawer(false);
                  pop("방");
                }}
              >
                <Icon name="plus" />
              </button>
            </nav>
            {activeRoom && (liveNow.length > 0 || drawer) ? (
              <div className="channelInfo">
                <div className="channelTitle">
                  <button title={room!.title} onClick={showRooms}>
                    {room!.title}
                  </button>
                  <button
                    aria-label="대화방 설정"
                    onClick={() => {
                      setDrawer(false);
                      const tools = document.querySelector<HTMLDetailsElement>(
                        ".roomwire .roomTools",
                      );
                      if (tools) tools.open = !tools.open;
                    }}
                  >
                    <Icon name="more" />
                  </button>
                </div>
                <h3>채팅</h3>
                <button
                  className="channelLink"
                  aria-current={!liveNow.length ? "page" : undefined}
                  onClick={() => {
                    setDrawer(false);
                    setPanel("");
                    requestAnimationFrame(() =>
                      document
                        .querySelector<HTMLInputElement>(
                          ".chatwire .composer input",
                        )
                        ?.focus(),
                    );
                  }}
                >
                  <b>#</b>대화
                </button>
                <h3>라이브 방</h3>
                {liveNow.map((s) => (
                  <button
                    key={s.streamId}
                    className="channelLink"
                    aria-current={s.streamId === streamId ? "page" : undefined}
                    onClick={() => {
                      setDrawer(false);
                      if (host || (connected && s.streamId === streamId)) {
                        document
                          .querySelector(".streamwire")
                          ?.scrollIntoView({ block: "nearest" });
                        if (host && s.streamId !== streamId) setGrid(true);
                      } else run(() => connect(live, false, s.streamId));
                    }}
                  >
                    <img className="figGlyph" src={radioIcon} alt="" />
                    <span>{s.publisher.name}의 라이브</span>
                  </button>
                ))}
                {!liveNow.length &&
                  (l ? (
                    <small>방송 준비 중</small>
                  ) : (
                    <button
                      className="channelLink"
                      onClick={() => {
                        setDrawer(false);
                        setLink("");
                        publishPanel(true);
                      }}
                    >
                      <Icon name="plus" />
                      라이브 시작하기
                    </button>
                  ))}
                <h3>멤버 {members.length}</h3>
                {members.map((m) => {
                  const broadcasting = liveNow.some(
                    (s) => s.publisher.userId === m.user.userId,
                  );
                  const online = m.user.userId === uid || m.online;
                  return (
                    <button
                      className="channelMember"
                      key={m.user.userId}
                      onClick={() => {
                        setDrawer(false);
                        detail(m.user);
                      }}
                    >
                      <Face x={m.user} />
                      <span>
                        {m.user.name}
                        <small
                          className={
                            broadcasting ? "onAir" : online ? "online" : ""
                          }
                        >
                          {broadcasting
                            ? "라이브 중"
                            : online
                              ? "접속 중"
                              : "오프라인"}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="sideDetail">
                <section>
                  <div className="rowTitle">
                    <button onClick={showRooms}>대화방</button>
                    <button
                      aria-label="그룹 대화방 만들기"
                      onClick={() => pop("방")}
                    >
                      <Icon name="plus" />
                    </button>
                  </div>
                  {roomList.map((x: Data) => (
                    <button
                      key={x.roomId}
                      {...contextProps("room", x)}
                      className="sideItem"
                      aria-current={r === x.roomId ? "page" : undefined}
                      onClick={() =>
                        r === x.roomId ? jump("홈") : run(() => enter(x))
                      }
                    >
                      <i>
                        <img
                          src={
                            x.imageUrl ||
                            (r === x.roomId
                              ? "/design/Group11-42.svg"
                              : "/design/Group10-8.svg")
                          }
                          alt=""
                        />
                      </i>
                      <span>
                        <strong>
                          {x.title}
                          {prefs[x.roomId]?.pin && (
                            <img
                              width="14"
                              src="/design/IconPin-19.svg"
                              alt="고정"
                            />
                          )}
                        </strong>
                        <small>{x.lastMessage || "메시지가 없어요"}</small>
                      </span>
                      <small>
                        {x.lastActivityAt &&
                          new Date(x.lastActivityAt).toLocaleTimeString(
                            "ko-KR",
                            {
                              hour: "2-digit",
                              minute: "2-digit",
                              hour12: false,
                            },
                          )}
                        {prefs[x.roomId]?.mute
                          ? " · 무음"
                          : x.unreadCount > 0 && <b>{x.unreadCount}</b>}
                      </small>
                    </button>
                  ))}
                  {!roomList.length && (
                    <button className="muted" onClick={() => pop("방")}>
                      그룹 대화방 만들기
                    </button>
                  )}
                </section>
                <section>
                  <div className="rowTitle">
                    <button onClick={() => jump("친구")}>친구</button>
                    <small>
                      {friends.filter((x) => x.online || x.live).length}명 접속
                      중
                    </small>
                  </div>
                  {friends.map((x) => (
                    <button
                      key={x.user.userId}
                      {...contextProps("friend", x)}
                      data-live={!!x.live}
                      className="sideItem"
                      onClick={() =>
                        x.live
                          ? watch(x.live, x.streamId)
                          : run(() => startDM(x.user))
                      }
                    >
                      <Face x={x.user} />
                      <span>
                        {playerName(x.user)}
                        <small
                          style={{
                            color: x.live
                              ? "#ff767d"
                              : x.online
                                ? "#46dea1"
                                : "",
                          }}
                        >
                          {friendStatus(x,home.liveRooms)}
                        </small>
                      </span>
                    </button>
                  ))}
                  {!friends.length && (
                    <button onClick={view === "친구" ? openFriendInvite : () => jump("친구")}>친구 초대하기</button>
                  )}
                </section>
              </div>
            )}
          </aside>
          {context && (
            <div
              className="sideBackdrop"
              onClick={() => menu(undefined)}
              onKeyDown={(e) => {
                if (e.key === "Escape") menu(undefined);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                menu(undefined);
              }}
            >
              <div
                role="menu"
                className={"sidePopup " + context.kind}
                style={{ left: context.left, top: context.top }}
              >
                {context.kind === "room" ? (
                  <>
                    <button
                      autoFocus
                      onClick={() => toggleRoom(context.item.roomId, "pin")}
                    >
                      <img src="/design/IconPin1-33.svg" alt="" />
                      {prefs[context.item.roomId]?.pin
                        ? "고정 해제"
                        : "맨 위에 고정하기"}
                    </button>
                    <button
                      title="이 브라우저에서 읽지 않은 메시지 배지 표시"
                      onClick={() => toggleRoom(context.item.roomId, "mute")}
                    >
                      <img src="/design/Icon-34.svg" alt="" />
                      {prefs[context.item.roomId]?.mute
                        ? "알림 켜기"
                        : "알림 끄기"}
                    </button>
                    <button
                      className="danger"
                      onClick={() =>
                        run(async () => {
                          const roomId = context.item.roomId;
                          const info = await api(15, { roomId });
                          if (
                            info.ownerId === uid &&
                            (info.memberCount ??
                              (await api(22, info)).items.length) > 1
                          ) {
                            if (
                              await promptAction(
                                "새 방장을 정해 주세요",
                                "방장을 넘겨야 방에서 나갈 수 있어요.",
                                "방장 넘기기",
                              )
                            ) {
                              if (r !== roomId) {
                                await enter(info);
                                afterEnter("설정");
                              } else setPanel("설정");
                            }
                            return;
                          }
                          if (
                            !(await ask(
                              context.item.title + " 대화방을 나갈까요?",
                            ))
                          )
                            return;
                          await api(18, { roomId }, {});
                          if (r === roomId) leave();
                          await refresh();
                        })
                      }
                    >
                      <img src="/design/IconLogOut-35.svg" alt="" />
                      대화방 나가기
                    </button>
                  </>
                ) : (
                  <FriendCard
                    friend={context.item}
                    rooms={roomList.filter((x) => x.ownerId === uid)}
                    close={() => menu(undefined)}
                    profile={() => detail(context.item.user)}
                    watch={() =>
                      watch(context.item.live, context.item.streamId)
                    }
                    report={() => report(context.item.user)}
                    run={run}
                    refresh={refresh}
                    open={enter}
                    create={() => {
                      preselect(context.item.user.userId);
                      pop("방");
                    }}
                  />
                )}
              </div>
            </div>
          )}
          <nav className="phoneNav">
            <button
              aria-pressed={!profile && view === "홈" && !room}
              onClick={() => {
                leave();
                jump("홈");
              }}
            >
              <Icon name="home" />홈
            </button>
            <button
              aria-pressed={!profile && (view === "대화방" || view === "DM")}
              onClick={showRooms}
            >
              <NavIcon n="대화" />
              대화
            </button>
            <button
              aria-pressed={!profile && view === "친구"}
              onClick={() => jump("친구")}
            >
              <NavIcon n="친구" />
              친구
            </button>
            <button
              aria-label="내 프로필"
              aria-pressed={!!profile && profile.user.userId === uid}
              onClick={() => detail(me!.user)}
            >
              <NavIcon n="프로필" />내 정보
            </button>
          </nav>
          {pendingGame && (
            <Sheet
              title={pendingGame + " 라이브 시작하기"}
              close={() => chooseGame("")}
            >
              <p>송출할 대화방을 선택해 주세요.</p>
              {roomList.map((x) => (
                <button
                  key={x.roomId}
                  onClick={() =>
                    run(async () => {
                      const game = pendingGame;
                      chooseGame("");
                      await enter(x);
                      setGameName(game);
                      publishPanel(true);
                    })
                  }
                >
                  {x.title}
                </button>
              ))}
              <button
                onClick={() => {
                  queueGame(pendingGame);
                  chooseGame("");
                  pop("방");
                }}
              >
                그룹 대화방 만들기
              </button>
            </Sheet>
          )}
          {popup === "방" && (
            <NewRoom
              friends={friends}
              selected={selectedFriends}
              choose={chooseFriends}
              close={() => pop("")}
              enter={async (x) => {
                await enter(x);
                if (newRoomGame) {
                  setGameName(newRoomGame);
                  publishPanel(true);
                }
                await refresh();
              }}
            />
          )}
        </>
      )}
      {renameClip && (
        <Sheet title="제목 수정" close={() => renameTarget(undefined)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const title = String(
                new FormData(e.currentTarget).get("title"),
              ).trim();
              run(async () => {
                await api(59, renameClip, { title });
                renameTarget(undefined);
                await refresh();
              });
            }}
          >
            <input
              name="title"
              required
              maxLength={80}
              defaultValue={renameClip.title}
            />
            <button>저장</button>
          </form>
        </Sheet>
      )}
      {uid && friendInput !== undefined && (
        <AddFriend
          key={friendInput}
          initial={friendInput}
          uid={uid}
          close={() => addFriend(undefined)}
          refresh={() => run(() => refresh())}
          viewProfile={(user) => {
            addFriend(undefined);
            detail(user);
          }}
        />
      )}
      {retryDM && (
        <Sheet title="메시지를 보내지 못했어요" close={() => setRetryDM(undefined)}>
          <p>인터넷 연결을 확인하고 다시 보내 주세요.</p>
          <button onClick={() => setRetryDM(undefined)}>취소</button>
          <button className="accent" onClick={retryDM}>다시 보내기</button>
        </Sheet>
      )}
      {socialError && (
        <Sheet title={socialError} close={() => showSocialError("")}>
          <button className="accent" onClick={() => showSocialError("")}>확인</button>
        </Sheet>
      )}
      {friendInvite && <InviteFriend url={friendInvite} close={() => inviteFriend("")} />}
      {reportUser && (
        <Sheet
          title={reportUser.name + "님 계정 신고하기"}
          close={() => report(undefined)}
        >
          <form
            className="reportForm"
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              run(async () => {
                if (!data.reason) {
                  await promptAction(
                    "신고 사유를 선택해 주세요",
                    "사유를 골라야 신고할 수 있어요.",
                  );
                  return;
                }
                await api(89, reportUser, data);
                report(undefined);
                await promptAction(
                  "신고가 접수됐어요",
                  "내용을 확인한 뒤 조치할게요.",
                );
              });
            }}
          >
            {Object.entries({
              abuse: "욕설이나 괴롭힘",
              image: "부적절한 커스텀 이미지 사용",
              content: "부적절한 방송이나 클립",
              impersonation: "다른 사람 사칭",
              other: "기타",
            }).map(([reason, label]) => (
              <label key={reason}>
                <input type="radio" name="reason" value={reason} />
                {label}
              </label>
            ))}
            <textarea
              placeholder="상세 내용 작성하기"
              name="detail"
              maxLength={500}
            />
            <button>신고하기</button>
          </form>
        </Sheet>
      )}
      {endDialog && (
        <Sheet
          title={
            streams.length > 1 ? "내 송출을 끌까요?" : "라이브를 종료할까요?"
          }
          close={() => askEnd(false)}
        >
          <p>
            {streams.length > 1
              ? "다른 사람의 방송은 계속돼요."
              : "방송이 끝나도 대화방은 유지돼요."}
          </p>
          <button onClick={() => askEnd(false)}>취소</button>
          {btn("종료하기", async () => {
            askEnd(false);
            await finishAction.current();
          })}
        </Sheet>
      )}
      {note && (
        <p role="status" onClick={() => say("")}>
          {note} ×
        </p>
      )}
      {uid && devices && <DesktopPanel />}
      {uid && job && job.status !== "ready" && (
        <div aria-live="polite">
          {job.status === "queued"
            ? "클립 저장 대기 중"
            : job.status === "encoding"
              ? "영상 변환 중"
              : problem[job.failureCode] || "영상 처리 실패"}
          {job.status === "failed" &&
            btn("다시 처리", async () => setJob(await api(57, job)))}
          {job.status === "failed" &&
            btn("닫기", async () => setJob(undefined))}
        </div>
      )}
      {previewRoom && (
        <div
          className="shadeWire inviteWire"
          role="dialog"
          aria-label="초대 링크로 입장"
        >
          <b>PLYT</b>
          <section>
            <i>{previewRoom.title.slice(0, 2)}</i>
            <p>
              {previewRoom.inviter?.name
                ? previewRoom.inviter.name + "님이 초대했어요"
                : "그룹 대화방에 초대받았어요"}
            </p>
            <h2>{previewRoom.title}</h2>
            {previewRoom.memberCount != null && (
              <p>
                멤버 {previewRoom.memberCount}명{" "}
                {previewRoom.onlineCount != null &&
                  " · " + previewRoom.onlineCount + "명 접속 중"}
              </p>
            )}
            {btn("참여하기", async () => {
              if (!uid) {
                if (
                  await promptAction(
                    "로그인이 필요해요",
                    "로그인하면 초대받은 방으로 바로 이동해요.",
                    "로그인하기",
                  )
                ) {
                  sessionStorage.setItem("plyt.join", previewRoom.token);
                  previewInvite(undefined);
                }
                return;
              }
              const room = await api(25, {}, { token: previewRoom.token });
              previewInvite(undefined);
              await enter(room);
              await refresh();
            })}
            <button
              onClick={() => {
                fragment.delete("invite");
                sessionStorage.removeItem("plyt.join");
                previewInvite(undefined);
              }}
            >
              취소
            </button>
          </section>
        </div>
      )}
      {link && (
        <div
          className={
            "popoverwire linkWire" +
            (link.includes("#profile=")
              ? " shareProfile"
              : clip
                ? " shareClip"
                : "")
          }
          role="dialog"
        >
          {link.includes("#profile=") && profile && (
            <div className="shareOwner">
              <Face x={profile.user} />
              <b>{profile.user.name}님의 프로필</b>
            </div>
          )}
          <button onClick={() => setLink("")}>닫기</button>
          {clip ? (
            <>
              <h2>클립 공유</h2>
              <div className="shareCover">
                {clip.clip.thumbnailUrl && (
                  <img alt="" src={clip.clip.thumbnailUrl} />
                )}
                <Icon name="play" />
              </div>
              <h3>{clip.clip.title}</h3>
            </>
          ) : (
            "공유 링크 "
          )}
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          {btn("복사", async () => {
            await navigator.clipboard.writeText(link);
            say("링크를 복사했어요.");
          })}
          {typeof navigator.share === "function" && (
            <button
              onClick={() => navigator.share({ url: link }).catch(() => {})}
            >
              더보기
            </button>
          )}
        </div>
      )}
      {!uid && ready && !clip && !previewRoom && (
        <Auth
          key={onboarding ? "profile" : "login"}
          profileOnly={onboarding}
          recovery={recovery}
          done={account}
          fail={fail}
          social={["kakao", "google"].map((p) => oauthButton(p))}
        />
      )}
      {clip && (
        <section
          className={short ? "detailViewer verticalViewer" : "detailViewer"}
        >
          <div className="viewerContent">
            <span className="clipCoffee">
              <CoffeeStrip compact />
            </span>
            <button
              className="exitWire"
              aria-label="클립 닫기"
              onClick={() => play(undefined)}
            >
              ×
            </button>
            <video
              poster={clip.clip.thumbnailUrl}
              key={clip.clip.clipId}
              controls
              autoPlay
              playsInline
              onWheel={(e) => {
                if (
                  short &&
                  Math.abs(e.deltaY) > 15 &&
                  Date.now() - wheelAt.current > 650
                ) {
                  wheelAt.current = Date.now();
                  stepClip(e.deltaY > 0 ? 1 : -1);
                }
              }}
              onTouchStart={(e) => {
                touchY.current = e.touches[0].clientY;
              }}
              onTouchEnd={(e) => {
                const distance = touchY.current - e.changedTouches[0].clientY;
                if (short && Math.abs(distance) > 65)
                  stepClip(distance > 0 ? 1 : -1);
              }}
              loop={short}
              src={clip.playbackUrl}
            />
            <h2>{clip.clip.title}</h2>
            {uid && (
              <>
                <div className="viewerActions">
                  <Face x={clip.clip.author} />
                  {short ? (
                    <button onClick={() => toggleAuthor(!authorCard)}>
                      {clip.clip.author.name}
                    </button>
                  ) : (
                    userButton(clip.clip.author)
                  )}
                  {short && authorCard && (
                    <div className="authorMini">
                      <Face x={clip.clip.author} />
                      <b>{clip.clip.author.name}</b>
                      <button onClick={() => toggleAuthor(false)}>×</button>
                      {uid &&
                        uid !== clip.clip.author.userId &&
                        btn(authorInfo?.following ? "팔로잉" : "팔로우", () =>
                          following(clip.clip.author, !authorInfo?.following),
                        )}
                      <button onClick={() => detail(clip.clip.author)}>
                        프로필 보기
                      </button>
                    </div>
                  )}
                  {clip.clip.author.userId !== uid &&
                    authorInfo?.user.userId === clip.clip.author.userId &&
                    btn(authorInfo?.following ? "팔로잉" : "팔로우", () =>
                      following(clip.clip.author, !authorInfo?.following),
                    )}
                  <div className="socialRail">
                    <span>조회 {clip.clip.viewCount ?? 0}</span>
                    {short && (
                      <>
                        <button onClick={() => stepClip(-1)}>↑</button>
                        <button onClick={() => stepClip(1)}>↓</button>
                        <button onClick={() => discuss(!shortComments)}>
                          댓글 {clip.clip.commentCount}
                        </button>
                      </>
                    )}
                    {!short && (
                      <button onClick={() => setShort(true)}>
                        쇼츠로 보기
                      </button>
                    )}
                    {clip.clip.visibility === "public" &&
                      clip.clip.author.userId !== uid &&
                      btn("공유", async () =>
                        setLink(
                          location.origin + "/v1#clip=" + clip.clip.clipId,
                        ),
                      )}

                    {btn(
                      (clip.clip.liked ? "좋아요 취소 " : "좋아요 ") +
                        clip.clip.likeCount,
                      async () => {
                        await api(68, H, { liked: !clip.clip.liked });
                        await open(H);
                        await refresh();
                      },
                    )}
                    {short &&
                      clip.clip.author.userId === uid &&
                      clip.clip.visibility === "public" &&
                      btn("공유", async () => {
                        const z = await api(62, H);
                        setLink(z.url);
                        play({ ...clip, shareId: z.shareId });
                      })}
                  </div>
                  {clip.clip.author.userId === uid && (
                    <>
                      {btn(
                        clip.clip.visibility === "private"
                          ? "전체 공개"
                          : "비공개 전환",
                        async () => {
                          await api(59, H, {
                            visibility:
                              clip.clip.visibility === "private"
                                ? "public"
                                : "private",
                          });
                          setLink("");
                          await open(H);
                          await refresh();
                        },
                      )}
                      {clip.clip.visibility === "public" &&
                        btn("외부 공유", async () => {
                          const z = await api(62, H);
                          setLink(z.url);
                          play({ ...clip, shareId: z.shareId });
                        })}
                      {clip.shareId &&
                        btn("링크 폐기", async () => {
                          await api(63, { ...H, shareId: clip.shareId });
                          setLink("");
                          await open(H);
                        })}
                      {r && btn("방에 보내기", () => api(61, R, H))}
                      {btn("클립 삭제", async () => {
                        if (await ask("클립을 삭제할까요?")) {
                          await api(60, H);
                          play(undefined);
                          await refresh();
                        }
                      })}
                    </>
                  )}
                </div>
                {(!short || shortComments) && (
                  <section className="commentBox">
                    {short && (
                      <button
                        className="exitWire"
                        aria-label="댓글 닫기"
                        onClick={() => discuss(false)}
                      >
                        ×
                      </button>
                    )}
                    <h3>댓글 {clip.clip.commentCount}</h3>
                    {comments.map((x) => (
                      <p key={x.commentId}>
                        {userButton(x.author)} {x.text}{" "}
                        {uid === x.author.userId &&
                          btn("삭제", async () => {
                            await api(71, x);
                            await open(H);
                          })}
                      </p>
                    ))}
                    {form("댓글 등록", ["text|댓글"], async (b) => {
                      await api(70, H, b);
                      await open(H);
                    })}
                  </section>
                )}
              </>
            )}
            <button onClick={() => play(undefined)}>닫기</button>
          </div>
          {!short && (
            <aside>
              <h3>추천 쇼츠</h3>
              <Cards items={recs.slice(0, 3)} open={(x) => visit(x, true)} />
              <h3>추천 콘텐츠</h3>
              <Cards items={recs.slice(0, 8)} open={(x) => visit(x)} />
              {!recs.length && <small>다른 공개 클립이 없어요.</small>}
            </aside>
          )}
        </section>
      )}
      {uid && (
        <>
          {results.length > 0 && (
            <div className="popoverwire">
              <h3>검색 결과</h3>
              {results.map((x) => (
                <div
                  key={x.clipId || x.userId}
                  onClick={() => searchResults([])}
                >
                  {x.clipId ? btn(x.title, () => open(x)) : userButton(x)}
                </div>
              ))}
              <button onClick={() => searchResults([])}>닫기</button>
            </div>
          )}
          {people.length > 0 && (
            <div className="popoverwire">
              {people.map((p) => (
                <div key={p.userId} onClick={() => showPeople([])}>
                  {userButton(p)}
                </div>
              ))}
              <button onClick={() => showPeople([])}>목록 닫기</button>
            </div>
          )}
          {profile && (
            <section
              className={
                ["계정", "알림", "커스텀 이미지"].includes(tab)
                  ? "profileDetail fullSettings"
                  : "profileDetail"
              }
            >
              <button
                className="exitWire"
                onClick={() => {
                  setTab("");
                  showPeople([]);
                  setProfile(undefined);
                }}
              >
                ×
              </button>
              {["계정", "알림", "커스텀 이미지"].includes(tab) ? (
                <div className="settingsDetail">
                  <section>
                    <h3>설정</h3>
                    {["계정", "알림", "커스텀 이미지"].map((t) => (
                      <button
                        key={t}
                        aria-pressed={tab === t}
                        onClick={() => setTab(t)}
                      >
                        {t}
                      </button>
                    ))}
                    <button onClick={() => setTab("")}>내 프로필</button>
                  </section>
                  <div>
                    {tab === "커스텀 이미지" ? (
                      <>
                        <EffectSettings fail={fail} />{" "}
                        <details className="advancedPhoto">
                          <summary>추가 이미지 설정</summary>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const f = new FormData(e.currentTarget);
                              run(async () =>
                                track({
                                  ...(await api(47, {}, f)),
                                  usage: f.get("usage"),
                                }),
                              );
                            }}
                          >
                            <select name="usage" aria-label="이미지 용도">
                              <option value="cheer">응원</option>
                              <option value="win">미션 성공</option>
                              <option value="lose">미션 실패</option>
                              {r && <option value="room">방 이미지</option>}
                            </select>
                            <input
                              type="file"
                              required
                              name="file"
                              accept="image/jpeg,image/png,image/webp"
                            />
                            <button>이미지 검수 요청</button>
                          </form>
                        </details>
                        {pending && (
                          <p>
                            {pending.status} · {pending.assetId}
                            {btn("승인 상태 조회", async () =>
                              track({
                                ...pending,
                                ...(await api(48, pending)),
                              }),
                            )}
                            {pending.status === "approved" &&
                              btn("이미지 적용", async () => {
                                if (pending.usage === "avatar")
                                  setMe(
                                    await api(
                                      80,
                                      {},
                                      { avatarId: pending.assetId },
                                    ),
                                  );
                                else if (pending.usage === "room")
                                  setRoom(
                                    await api(16, R, {
                                      imageId: pending.assetId,
                                    }),
                                  );
                                else {
                                  await api(
                                    88,
                                    { slot: pending.usage },
                                    { assetId: pending.assetId },
                                  );
                                }
                                track(undefined);
                                say("적용했습니다");
                              })}
                          </p>
                        )}
                      </>
                    ) : tab === "알림" ? (
                      <>
                        <h2>알림</h2>
                        <label>
                          <input
                            type="checkbox"
                            checked={notice}
                            onChange={(e) => {
                              setNotice(e.target.checked);
                              localStorage.setItem(
                                "notice." + uid,
                                e.target.checked ? "on" : "off",
                              );
                            }}
                          />
                          이 브라우저에서 읽지 않은 알림 수 표시
                        </label>
                      </>
                    ) : (
                      <>
                        <h2>계정</h2>
                        <h3>로그인 정보</h3>
                        <fieldset>
                          <legend>계정</legend>
                          <p>
                            {me?.email} ·{" "}
                            {me?.providers
                              ?.map((v: string) =>
                                v === "google"
                                  ? "Google"
                                  : v === "kakao"
                                    ? "카카오"
                                    : "이메일",
                              )
                              .join(" / ")}
                          </p>
                        </fieldset>
                        <h3>소셜 계정 연동</h3>
                        <fieldset className="providers">
                          {["kakao", "google"].map((p) => (
                            <div key={p}>
                              <span>
                                {p === "google" ? "Google" : "카카오"}
                                <small>
                                  {me?.providers?.includes(p)
                                    ? "연결됨"
                                    : "연결되지 않음"}
                                </small>
                              </span>
                              {me?.providers?.includes(p)
                                ? me.providers.length > 1
                                  ? oauthButton(p, "unlink")
                                  : null
                                : oauthButton(p, "link")}
                            </div>
                          ))}
                        </fieldset>
                        <div className="planRow">
                          <p>이용권 · {plan}</p>
                          {["following", "followers"].map((direction) => (
                            <span key={direction}>
                              {btn(
                                direction === "following"
                                  ? "팔로잉 목록"
                                  : "팔로워 목록",
                                async () =>
                                  showPeople(
                                    (
                                      await api(74, {}, undefined, {
                                        direction,
                                      })
                                    ).items,
                                  ),
                              )}
                            </span>
                          ))}
                        </div>
                        <h3>계정 관리</h3>
                        <div className="accountActions">
                          <button
                            onClick={() => {
                              setProfile(undefined);
                              showDevices(!devices);
                            }}
                          >
                            Windows 기기
                          </button>
                          <button onClick={() => jump("삭제한 방")}>
                            삭제한 방
                          </button>
                          <CoffeeStrip settings />
                          {btn("회원 탈퇴", async () => {
                            if (
                              (await askName(
                                "탈퇴하면 로그인이 중단되고 클립이 비공개로 바뀝니다. 기존 메시지와 댓글은 남습니다. 계속하려면 닉네임을 입력하세요.",
                              )) !== me!.user.name
                            )
                              return;
                            await api(90, {}, { confirmUserId: uid });
                            localStorage.removeItem("roomPrefs." + uid);
                            location.replace("/v1");
                          })}
                          {btn("로그아웃", logout)}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <span className="profileCoffee">
                    <CoffeeStrip compact />
                  </span>
                  <h2 className="mobileProfileLabel">
                    {profile.user.userId === uid
                      ? "내 정보"
                      : profile.user.name}
                  </h2>
                  <div
                    className="profileBanner"
                    data-self={profile.user.userId === uid}
                  >
                    <Face x={profile.user} />
                    <div>
                      <h2 className="playerName">
                        {profile.user.name}
                        {profile.user.userId === uid && profile.user.tag && <span>#{profile.user.tag}</span>}
                      </h2>
                      {profile.user.userId === uid &&
                        btn(
                          profile.user.tag ? "닉네임#태그 복사" : "ID 복사",
                          async () => {
                            await navigator.clipboard.writeText(
                              profile.user.tag ? playerName(profile.user) : uid,
                            );
                            say("친구 추가용 ID를 복사했어요.");
                          },
                        )}
                      {profile.bio && <small>{profile.bio}</small>}
                      <small>
                        <span>팔로워 {profile.followerCount}</span>{" "}
                        <span>팔로잉 {profile.followingCount}</span>
                        <span>
                          전체 조회수{" "}
                          {profile.totalViews?.toLocaleString("ko-KR") ?? "—"}
                        </span>
                      </small>
                    </div>
                    {profile.user.userId === uid && (
                    <button
                      onClick={() =>
                        setLink(
                          location.origin +
                            "/v1#profile=" +
                            profile.user.userId,
                        )
                      }
                    >
                      <Icon name="share" /> 공유
                    </button>
                    )}
                    {profile.user.userId === uid ? (
                      <>
                        <button onClick={() => setTab("계정")}>
                          <Icon name="settings" />
                          설정
                        </button>
                        <button
                          className="accent"
                          onClick={() => setTab("수정")}
                        >
                          프로필 수정
                        </button>
                        <button className="profileLogout" onClick={logout}>
                          로그아웃
                        </button>
                      </>
                    ) : (
                      <>
                        <button className="friendDM" onClick={() => run(() => startDM(profile.user))}>
                          <img src={dmIcon} alt="" />DM
                        </button>
                        <button className="accent" onClick={() => run(async () => {
                          await api(72, profile.user, { following: !profile.following });
                          setProfile(await api(78, profile.user));
                          await refresh();
                        })}>
                          <img src={inviteIcon} alt="" />{profile.following ? "팔로우 취소" : "팔로우"}
                        </button>
                        <details className="peerMenu" onKeyDown={e => {
                          if (e.key === "Escape") e.currentTarget.open = false;
                        }} onBlur={e => {
                          if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
                        }}>
                          <summary aria-label="프로필 더보기"><Icon name="more" /></summary>
                          <div onClick={e => {e.currentTarget.closest("details")!.open = false}}>
                            {btn(profile.blocked ? "차단 해제" : "차단하기", async () => {
                              if (!profile.blocked && !(await ask(profile.user.name + "님을 차단할까요?"))) return;
                              await api(73, profile.user, {blocked: !profile.blocked});
                              setProfile(await api(78, profile.user));
                              await refresh();
                            })}
                            <button onClick={() => report(profile.user)}>신고하기</button>
                          </div>
                        </details>
                      </>
                    )}
                  </div>
                  <h2>
                    {profile.user.userId === uid
                      ? "내 클립"
                      : profile.user.name + "님의 클립"}
                  </h2>
                  <Cards items={profileClips} open={(x) => visit(x)} />
                  {!profileClips.length && <p>표시할 클립이 없어요.</p>}
                  {tab === "수정" && (
                    <ProfileEditor
                      me={me!}
                      close={() => setTab("")}
                      saved={(next) => {
                        setMe(next);
                        setProfile(
                          (old) =>
                            old && { ...old, user: next.user, bio: next.bio },
                        );
                        setTab("");
                        say("프로필을 저장했어요.");
                      }}
                    />
                  )}{" "}
                </>
              )}
            </section>
          )}
          <div className={view === "알림" ? "wirebody alertsWire" : "wirebody"}>
            {view === "대화방" && (
              <div className="channelMobile">
                <button
                  aria-label="대화방 사이드바 열기"
                  onClick={() => setDrawer(true)}
                >
                  ☰
                </button>
                <CoffeeStrip compact />
              </div>
            )}
            {view === "알림" && (
              <button
                className="alertDismiss"
                aria-label="알림 닫기"
                onClick={() => jump("홈")}
              />
            )}
            {view === "공식 봇" && uid && (
              <BotConversation key={uid} account={uid} back={()=>jump("친구")}
                invite={()=>{jump("친구");addFriend("")}}
                create={()=>{jump("친구");pop("방")}} />
            )}
            {view !== "홈" && view !== "공식 봇" && (
              <section className="feedwire" data-view={view}>
                <div className="rowTitle">
                  <h2>
                    {view === "최신" || view === "팔로잉"
                      ? "공개 숏츠와 클립"
                      : view === "친구"
                        ? `친구 ${rows.length}명`
                        : view === "내 클립"
                          ? "클립 보관함"
                          : view}
                  </h2>
                  {view === "친구" && (
                    <>
                      <button className="addByTag" onClick={() => addFriend("")}>
                        <Icon name="search" />친구 추가
                      </button>
                      <button className="accent" onClick={openFriendInvite}>
                        <img src={inviteIcon} alt="" />친구 초대
                      </button>
                    </>
                  )}
                  {view === "최신" && (
                    <>
                      <button
                        aria-pressed={sort === "popular"}
                        onClick={() => sortBy("popular")}
                      >
                        인기순
                      </button>
                      <button
                        aria-pressed={sort === "latest"}
                        onClick={() => sortBy("latest")}
                      >
                        최신순
                      </button>
                    </>
                  )}
                </div>
                {view !== "친구" && <nav>
                  {(view === "최신" || view === "팔로잉"
                    ? ["최신", "팔로잉"]
                    : view === "DM" || view === "대화방"
                      ? ["친구", "DM", "대화방"]
                      : [view]
                  ).map((t) => (
                    <button
                      key={t}
                      aria-pressed={view === t}
                      onClick={() => jump(t)}
                    >
                      {t}
                    </button>
                  ))}
                  {btn("새로고침", () => refresh())}
                  <button onClick={() => jump("홈")}>닫기</button>
                </nav>}
                {view === "대화방" && (
                  <div className="mobileRoomSearch">
                    <input
                      placeholder="대화방 검색"
                      value={roomFilter}
                      onChange={(e) => filterRooms(e.target.value)}
                    />
                    <button aria-label="새 대화방" onClick={() => pop("방")}>
                      <Icon name="plus" />
                    </button>
                  </div>
                )}
                {view === "대화방" &&
                  form("방 만들기", ["title|대화방 이름"], async (b) => {
                    await enter((await api(14, {}, b)).room);
                    await refresh();
                  })}
                {import.meta.env.VITE_DIRECT && view==="내 클립" && <Recordings/>}
                {view === "친구" && uid && (
                  <OfficialBot key={uid} account={uid} open={() => jump("공식 봇")} />
                )}
                {!rows.length && view!=="친구" && view!=="내 클립" && <p>아직 표시할 항목이 없어요.</p>}
                {viewingFeed ? (
                  <Cards
                    items={rows}
                    manage={
                      view === "내 클립"
                        ? (x, action) =>
                            run(async () => {
                              if (action === "제목 수정") {
                                renameTarget(x);
                                return;
                              }
                              if (action === "삭제") {
                                if (await ask("클립을 삭제할까요?")) {
                                  await api(60, x);
                                  await refresh();
                                }
                                return;
                              }
                              if (x.visibility !== "public") {
                                say(
                                  "공유하려면 클립을 열어 전체 공개를 선택해 주세요.",
                                );
                                visit(x);
                                return;
                              }
                              const data = await api(62, x);
                              setShort(false);
                              await open(x);
                              setLink(data.url);
                              play((old) =>
                                old ? { ...old, shareId: data.shareId } : old,
                              );
                            })
                        : undefined
                    }
                    open={(x) => visit(x)}
                    shorts={(x) => visit(x, true)}
                  />
                ) : (
                  rows
                    .filter(
                      (x) =>
                        view !== "대화방" ||
                        String(x.title || x.peer?.name).includes(roomFilter),
                    )
                    .map((x, i) => (
                      <article key={x.clipId || x.conversationId || i}>
                        {x.clipId ? (
                          <>
                            <img src={x.thumbnailUrl} />
                            {btn(x.title, () => open(x))}
                            {userButton(x.author)} ♥ {x.likeCount}
                          </>
                        ) : x.notificationId ? (
                          <>
                            {x.actor && <Face x={x.actor} />}
                            <span className="alertText">
                              {x.actor && <>{userButton(x.actor)}님이 </>}
                              {(
                                {
                                  roomInvite: "방에 초대했어요",
                                  clipReady: "클립이 저장됐어요",
                                  liveStarted: "라이브를 시작했어요",
                                  follow: "팔로우했어요",
                                  like: "클립을 좋아해요",
                                  comment: "댓글을 남겼어요",
                                } as Record<string, string>
                              )[x.kind] || "새로운 소식"}
                            </span>
                            {x.kind === "liveStarted" &&
                              btn("보기", async () => {
                                const live = home.liveFriends?.find(
                                  (item: Data) =>
                                    item.liveId === x.resourceId ||
                                    item.roomId === x.resourceId,
                                );
                                const stream = live?.streams?.find(
                                  (s: Data) => s.state === "live",
                                );
                                if (!stream) {
                                  await promptAction(
                                    "라이브가 끝났어요",
                                    "지금은 볼 수 없어요.",
                                  );
                                  return;
                                }
                                watch(live, stream.streamId);
                              })}
                            {x.kind === "follow" && !x.readAt && x.actor && (
                              <>
                                {btn("맞팔로우", async () => {
                                  await api(72, x.actor, { following: true });
                                  await api(13, x);
                                  await refresh();
                                })}
                                {btn("거절", async () => {
                                  await api(13, x);
                                  await refresh();
                                })}
                              </>
                            )}
                            {x.kind === "roomInvite" &&
                              !x.readAt &&
                              ["accept", "decline"].map((d) => (
                                <span key={d}>
                                  {btn(
                                    d === "accept" ? "참여" : "거절",
                                    async () => {
                                      const z = await api(
                                        26,
                                        { invitationId: x.resourceId },
                                        { decision: d },
                                      );
                                      await api(13, x);
                                      if (z.room) await enter(z.room);
                                      else await refresh();
                                    },
                                  )}
                                </span>
                              ))}
                            {x.kind === "clipReady" &&
                              btn("재생", () => open({ clipId: x.resourceId }))}
                            {!x.readAt &&
                              !["follow", "roomInvite"].includes(x.kind) &&
                              btn("읽음", async () => {
                                await api(13, x);
                                await refresh();
                              })}
                          </>
                        ) : x.restoreUntil ? (
                          <>
                            {x.title}
                            {btn("복구", async () => {
                              await api(21, x);
                              await refresh();
                            })}
                          </>
                        ) : x.user ? (
                          <>
                            <div className="friendRow">
                              <button className="friendIdentity" onClick={() => detail(x.user)}>
                                <Face x={x.user} />
                                <span>{x.user.name}
                                  <small data-presence={friendRank(x)}>{friendStatus(x,home.liveRooms)}</small>
                                </span>
                              </button>
                              {x.live && (
                                <button
                                  className="accent"
                                  aria-label="시청하기"
                                  onClick={() => watch(x.live, x.streamId)}
                                >
                                  <img src={radioIcon} alt="" />시청하기
                                </button>
                              )}
                              <button className="friendDM" onClick={() => run(() => startDM(x.user))}><img src={dmIcon} alt="" />DM</button>
                              <button
                                aria-label="친구 메뉴"
                                onClick={(e) => {
                                  const rect =
                                    e.currentTarget.getBoundingClientRect();
                                  menu({
                                    kind: "friend",
                                    item: x,
                                    left: Math.max(5, rect.right - 280),
                                    top: Math.max(
                                      8,
                                      Math.min(rect.bottom, innerHeight - 280),
                                    ),
                                  });
                                }}
                              >
                                <Icon name="more" />
                              </button>
                            </div>
                          </>
                        ) : (
                          <button
                            className="roomListItem"
                            onClick={() => run(() => enter(x))}
                          >
                            {x.peer ? (
                              <Face x={x.peer} />
                            ) : (
                              <i>
                                <Icon name="game" />
                              </i>
                            )}
                            <span>
                              {x.title || x.peer?.name}
                              <small>
                                {x.liveId
                                  ? "라이브 중"
                                  : home.recentRooms?.find(
                                      (v: Data) => v.roomId === x.roomId,
                                    )?.lastMessage || "대화를 시작해 보세요"}
                              </small>
                            </span>
                          </button>
                        )}
                      </article>
                    ))
                )}
                {next && btn("더 보기", () => refresh(next))}
              </section>
            )}
            <section
              className={
                room
                  ? room.peer ? "roomwire directDM" : l && streams.length > 1
                    ? "roomwire manyLive"
                    : "roomwire"
                  : "homepanelwire"
              }
              hidden={view !== "홈" && view !== "알림"}
            >
              {!room ? (
                <>
                  <div className="phoneHome">
                    <h2>라이브 중인 친구</h2>
                    <div className="mobileLives">
                      {friends
                        .filter((x) => x.live)
                        .map((x) => (
                          <button
                            key={x.user.userId}
                            onClick={() => watch(x.live, x.streamId)}
                          >
                            <Face x={x.user} />
                            {x.user.name}
                          </button>
                        ))}
                      {!home.liveFriends?.length && (
                        <small>지금 방송 중인 친구가 없어요.</small>
                      )}
                    </div>
                    <h2>인기 클립</h2>
                    <Cards
                      items={popularClips.slice(0, 2)}
                      open={(x) => visit(x, true)}
                    />
                    {!popularClips.length && <p>아직 공개 클립이 없어요.</p>}
                    <h2>친구들의 새로운 클립</h2>
                    <Cards
                      items={home.followingClips || []}
                      open={(x) => visit(x)}
                    />
                    {!home.followingClips?.length && (
                      <button onClick={() => jump("친구")}>친구 찾기</button>
                    )}
                  </div>
                  <WireHome
                    startGame={chooseGame}
                    home={{
                      ...home,
                      liveFriends: ranked(home.liveFriends ?? [], prefs),
                    }}
                    search={(q) =>
                      run(async () => {
                        const result = await api(84, {}, undefined, {
                          type: "clips",
                          q,
                        });
                        searchResults(result.items);
                        if (!result.items.length) say("검색 결과가 없어요.");
                      })
                    }
                    watch={watch}
                    popular={
                      popularClips.length ? (
                        <Cards
                          items={popularClips.slice(0, 5)}
                          open={(x) => visit(x, true)}
                        />
                      ) : (
                        <button
                          className="emptywire"
                          onClick={() => jump("최신")}
                        >
                          아직 공개 클립이 없어요
                        </button>
                      )
                    }
                    open={(x) => visit(x, true)}

                    go={jump}
                  />
                </>
              ) : (
                <>
                  <div className="roomheadwire">
                    <button
                      title="대화 닫기"
                      aria-label="대화 닫기"
                      onClick={() => {leave(); if(room.peer) jump("친구")}}
                    >
                      ‹
                    </button>
                    {r && (
                      <button
                        className="channelToggle"
                        aria-label="대화방 사이드바 열기"
                        onClick={() => setDrawer(true)}
                      >
                        ☰
                      </button>
                    )}
                    {room.peer ? (
                      <Face x={room.peer} />
                    ) : (
                      <i>
                        <img
                          width="36"
                          src={room.imageUrl || "/design/Group11-42.svg"}
                          alt=""
                        />
                      </i>
                    )}
                    <h2>
                      {room.title || room.peer.name}
                      {room.peer && <small data-presence={peerFriend ? friendRank(peerFriend) : 2}>{peerFriend ? friendStatus(peerFriend,home.liveRooms) : "개인 대화"}</small>}
                      {r && (
                        <small>
                          멤버 {members.length}명 ·{" "}
                          <span>{onlineMembers.length}명 접속 중</span>
                        </small>
                      )}
                    </h2>
                    {!room.peer && <span className="channelCoffee">
                      <CoffeeStrip compact />
                    </span>}
                    <button
                      aria-label="대화 검색"
                      onClick={() =>
                        setPanel(panel === "대화 검색" ? "" : "대화 검색")
                      }
                    >
                      <img width="20" src="/design/IconSearch1-45.svg" alt="" />
                    </button>
                    <button
                      aria-pressed={panel === "파일 모아보기"}
                      aria-label="파일 모아보기"
                      onClick={() =>
                        setPanel(
                          panel === "파일 모아보기" ? "" : "파일 모아보기",
                        )
                      }
                    >
                      <img
                        width="20"
                        src={
                          panel === "파일 모아보기"
                            ? "/design/IconFileText-59.svg"
                            : "/design/IconFileText-46.svg"
                        }
                        alt=""
                      />
                    </button>
                    {r && !l && (
                      <button
                        className="accent"
                        onClick={() => {
                          setLink("");
                          document
                            .querySelector<HTMLDetailsElement>(".roomTools")
                            ?.removeAttribute("open");
                          publishPanel(true);
                        }}
                      >
                        <img src="/design/IconRadio-44.svg" alt="" width="18" />{" "}
                        라이브 시작하기
                      </button>
                    )}
                    {r && (
                      <button
                        hidden={!owner}
                        aria-label="초대"
                        className="inviteMember"
                        onClick={() => setPanel("초대")}
                      >
                        <img
                          width="20"
                          src={
                            panel === "파일 모아보기"
                              ? "/design/IconUser-60.svg"
                              : "/design/IconUser-47.svg"
                          }
                          alt=""
                        />
                      </button>
                    )}
                  </div>
                  {panel === "설정" && (
                    <Sheet title="방 설정" close={() => setPanel("")}>
                      <h3>방 설정 · 멤버 {members.length}명</h3>
                      {owner && (
                        <>
                          {btn("초대 링크", async () => {
                            const a = await api(23, R);
                            issued(a);
                            setLink(a.url);
                          })}
                          {invite?.roomId === r &&
                            btn("초대 철회", async () => {
                              await api(27, invite!);
                              issued(undefined);
                              setLink("");
                            })}
                          {form(
                            "방 이름 변경",
                            ["title|새 이름"],
                            async (b) => {
                              setRoom(await api(16, R, b));
                              await refresh();
                            },
                          )}
                        </>
                      )}
                      {members.map((a) => (
                        <div key={a.user.userId}>
                          {userButton(a.user)} {a.role}
                          {owner && a.user.userId !== uid && (
                            <>
                              {btn("양도", async () => {
                                if (await ask("방장을 양도할까요?"))
                                  await enter(
                                    await api(17, R, {
                                      userId: a.user.userId,
                                    }),
                                  );
                              })}
                              {btn("내보내기", async () => {
                                if (await ask("멤버를 내보낼까요?")) {
                                  await api(28, {
                                    ...R,
                                    userId: a.user.userId,
                                  });
                                  setMembers((await api(22, R)).items);
                                }
                              })}
                            </>
                          )}
                        </div>
                      ))}
                    </Sheet>
                  )}
                  {owner && panel === "초대" && (
                    <Sheet
                      title={room.title + "에 초대"}
                      close={() => setPanel("")}
                    >
                      {owner && (
                        <>
                          <p>초대 링크</p>
                          <div className="friendInviteLink">
                            <input
                              aria-label="초대 링크"
                              readOnly
                              placeholder="초대 링크 주소"
                              value={
                                invite?.roomId === r ? (invite?.url ?? "") : ""
                              }
                            />
                            {btn("복사", async () => {
                              const a =
                                invite?.roomId === r &&
                                (!invite?.expires ||
                                  Date.parse(invite.expires) > Date.now())
                                  ? invite!
                                  : await api(23, R);
                              issued({ ...a, roomId: r });
                              await navigator.clipboard.writeText(a.url);
                              say("초대 링크를 복사했어요.");
                            })}
                          </div>
                        </>
                      )}
                      <p className="inviteHeading">친구에게 바로 보내기</p>
                      {!friends.some(
                        (x) =>
                          !members.some((m) => m.user.userId === x.user.userId),
                      ) && <p>초대할 수 있는 친구가 없어요.</p>}
                      {friends
                        .filter(
                          (x) =>
                            !members.some(
                              (m) => m.user.userId === x.user.userId,
                            ),
                        )
                        .map((x) => (
                          <div className="friendRow" key={x.user.userId}>
                            <Face x={x.user} />
                            <span>
                              {x.user.name}
                              <small>{x.online ? "접속 중" : "오프라인"}</small>
                            </span>
                            {sent.includes(x.user.userId) ? (
                              <button disabled>보냄</button>
                            ) : (
                              btn("초대", async () => {
                                await api(24, R, {
                                  recipientId: x.user.userId,
                                });
                                setSent((v) => [...v, x.user.userId]);
                              })
                            )}
                          </div>
                        ))}
                    </Sheet>
                  )}
                  <div className={l ? "roomgridwire" : "roomgridwire idlewire"}>
                    <div
                      className={
                        drawingMenu ? "streamwire drawWire" : "streamwire"
                      }
                    >
                      {r && (
                        <details className="roomTools">
                          <summary title="더보기" aria-label="대화방 메뉴">
                            <img
                              width="20"
                              src="/design/IconEllipsis-48.svg"
                              alt=""
                            />
                          </summary>
                          <div
                            className="roomMenu"
                            onClick={(e) =>
                              (e.currentTarget.closest("details")!.open = false)
                            }
                          >
                            <button
                              hidden={!owner}
                              onClick={() => setPanel("초대")}
                            >
                              <img src="/design/IconUserPlus-55.svg" alt="" />
                              친구 초대
                            </button>
                            <button onClick={() => setPanel("설정")}>
                              <img src="/design/IconSettings-56.svg" alt="" />방
                              설정
                            </button>
                            <button
                              onClick={() =>
                                run(async () => {
                                  if (owner && members.length > 1) {
                                    if (
                                      await promptAction(
                                        "새 방장을 정해 주세요",
                                        "방장을 넘겨야 방에서 나갈 수 있어요.",
                                        "방장 넘기기",
                                      )
                                    )
                                      setPanel("설정");
                                    return;
                                  }
                                  if (
                                    await promptAction(
                                      "방에서 나갈까요?",
                                      "나가면 이전 대화를 다시 볼 수 없어요.",
                                      "나가기",
                                    )
                                  ) {
                                    await api(18, R, {});
                                    leave();
                                    await refresh();
                                  }
                                })
                              }
                            >
                              <img src="/design/IconLogOut-57.svg" alt="" />
                              대화방 탈퇴하기
                            </button>
                            {owner && (
                              <button
                                className="danger"
                                onClick={() =>
                                  run(async () => {
                                    if (
                                      await promptAction(
                                        "대화방을 삭제할까요?",
                                        "모든 멤버가 대화와 파일에 접근할 수 없게 돼요.",
                                        "삭제하기",
                                      )
                                    ) {
                                      await api(19, R);
                                      leave();
                                      await refresh();
                                    }
                                  })
                                }
                              >
                                <img src="/design/IconTrash2-58.svg" alt="" />
                                대화방 삭제
                              </button>
                            )}
                          </div>
                        </details>
                      )}
                      {r && (
                        <>
                          <div
                            className={
                              l &&
                              streams.length > 1 &&
                              connected &&
                              !edit &&
                              !replay
                                ? grid
                                  ? "multiStage"
                                  : "multiStage focusStreams"
                                : "singleStage"
                            }
                          >
                            <div
                              className={
                                edit || replay ? "stage12 mini12" : "stage12"
                              }
                              hidden={!l}
                            >
                              {connected && streams.length<2 && !edit && !replay && live?.state==="live" && (
                                <span className="studioLiveBadge">LIVE</span>
                              )}
                              {connected && !edit && !replay && floatOn && (
                                <div className="liveFloat" aria-live="polite">
                                  {floating.map((v) => (
                                    <div key={v.id} data-cheer={v.cheer}>
                                      <b>
                                        {v.cheer ? "♥ 응원 · " : ""}
                                        {v.name}
                                      </b>
                                      <span>{v.text}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              {missionMark && (
                                <div className={"missionMark " + missionMark}>
                                  {missionMark === "success" ? (
                                    <>
                                      <Icon name="crown" />
                                      미션 성공!
                                    </>
                                  ) : (
                                    "미션 실패"
                                  )}
                                </div>
                              )}
                              {reaction && (
                                <img
                                  className="reaction12"
                                  src={reaction}
                                  alt="실시간 반응"
                                />
                              )}
                              <video
                                ref={video}
                                playsInline
                                autoPlay
                                controlsList={
                                  document.fullscreenEnabled &&
                                  connected &&
                                  !edit &&
                                  !replay
                                    ? "nofullscreen"
                                    : undefined
                                }
                                controls={!replay}
                                muted={host || !!edit}
                              />
                              {connected && !edit && !replay && (
                                <Drawing
                                  key={streamId}
                                  readOnly={host}
                                  network
                                  video={video.current}
                                  emit={ink}
                                  listen={listen}
                                  locked={
                                    host ||
                                    !drawingMenu ||
                                    !(
                                      primary?.drawingEnabled ??
                                      live?.drawingEnabled
                                    ) ||
                                    !!edit
                                  }
                                />
                              )}
                            </div>
                            {!ending &&
                              streams.length > 1 &&
                              !edit &&
                              !replay && (
                                <section
                                  className={
                                    connected
                                      ? "otherStreams grouped"
                                      : "otherStreams"
                                  }
                                >
                                  <button onClick={() => setGrid(!grid)}>
                                    {grid ? "크게 보기" : "모아 보기"}
                                  </button>
                                  {streams
                                    .filter(
                                      (s) =>
                                        s.streamId !== streamId &&
                                        s.state === "live",
                                    )
                                    .map((s) => (
                                      <div key={s.streamId}>
                                        {!host &&
                                          btn(
                                            s.publisher.name + " 크게 보기",
                                            () =>
                                              connect(live, false, s.streamId),
                                          )}
                                        {host &&
                                          form(
                                            s.publisher.name + "에게 미션",
                                            ["text|미션 내용"],
                                            (b) =>
                                              api(43, L, {
                                                ...b,
                                                streamId: s.streamId,
                                              }),
                                          )}
                                        {connected && <SideStream item={s} />}
                                      </div>
                                    ))}
                                </section>
                              )}
                          </div>
                          {l && connected && (
                            <div
                              className="actionsWire"
                              data-interaction={interaction}
                            >
                              {primary?.publisher && <div className="studioIdentity">
                                <Face x={primary.publisher} />
                                <div><b>{primary.title || "라이브"}</b>
                                <small>{[primary.publisher.name,primary.gameName].filter(Boolean).join(" · ")}</small></div>
                              </div>}
                              {!edit && !replay && (
                                <>
                                  {!host && (
                                    <button
                                      onClick={() =>
                                        setInteraction(
                                          interaction === "미션" ? "" : "미션",
                                        )
                                      }
                                    >
                                      <Icon name="target" /> 미션
                                    </button>
                                  )}
                                  {!host && (
                                    <>
                                      <button
                                        onClick={() =>
                                          setInteraction(
                                            interaction === "응원"
                                              ? ""
                                              : "응원",
                                          )
                                        }
                                      >
                                        <Icon name="gift" /> 후원
                                      </button>

                                      <button
                                        aria-pressed={drawingMenu}
                                        onClick={() => {
                                          if (
                                            !primary?.drawingEnabled &&
                                            !live?.drawingEnabled
                                          )
                                            return say(
                                              "방송자가 그림을 허용하면 그릴 수 있어요.",
                                            );
                                          setDrawingMenu(!drawingMenu);
                                        }}
                                      >
                                        <Icon name="pen" /> 그리기
                                      </button>
                                    </>
                                  )}
                                  {document.fullscreenEnabled && (
                                    <button
                                      onClick={() => {
                                        const stage =
                                          video.current?.parentElement;
                                        if (stage)
                                          void stage
                                            .requestFullscreen()
                                            .catch(() =>
                                              say("전체 화면을 열 수 없어요."),
                                            );
                                      }}
                                    >
                                      댓글·그림 전체 화면
                                    </button>
                                  )}
                                  {host && source && video.current && (
                                    <HostMonitor
                                      key={streamId}
                                      video={video.current}
                                      stream={source.stream}
                                    />
                                  )}
                                  {host && primary?.drawingEnabled && (
                                    <button
                                      onClick={() => ink({ clear: true })}
                                    >
                                      그림 전체 지우기
                                    </button>
                                  )}
                                  <button
                                    aria-pressed={floatOn}
                                    onClick={() => {
                                      setFloating([]);
                                      floatToggle(!floatOn);
                                    }}
                                  >
                                    {floatOn ? "댓글 숨기기" : "댓글 표시"}
                                  </button>
                                </>
                              )}
                              {import.meta.env.VITE_DIRECT &&
                                connected &&
                                video.current && (
                                  <DirectTools
                                    key={streamId}
                                    streamId={streamId!}
                                    studioAvailable={currentBroadcast?.studioAvailable===true}
                                    host={!!source}
                                    video={video.current}
                                  />
                                )}
                              {!import.meta.env.VITE_DIRECT &&
                                connected &&
                                !edit &&
                                live?.state === "live" &&
                                (replay && video.current ? (
                                  <Replay
                                    key={streamId ?? l}
                                    liveId={l}
                                    streamId={streamId}
                                    live={video.current}
                                    host={!!host}
                                    close={() => setReplay(false)}
                                  />
                                ) : (
                                  btn("다시보기", async () => setReplay(true))
                                ))}
                              {!import.meta.env.VITE_DIRECT &&
                                !edit &&
                                <button className="accent clipAction" onClick={() => run(async () => {
                                  const requestId = ++editRequest.current;
                                  const snapshot = await api(53, L, undefined, {
                                    streamId,
                                  });
                                  if (
                                    requestId !== editRequest.current ||
                                    snapshot.streamId !== streamId
                                  ) {
                                    await api(54, snapshot).catch(() => {});
                                    return;
                                  }
                                  setReplay(false);
                                  setEdit(snapshot);
                                })}><Icon name="cut" /> 클립 생성</button>}

                              {!edit &&
                                !replay &&
                                interaction === "미션" &&
                                !host && (
                                  <div className="missionSheet">
                                    <button
                                      className="exitWire"
                                      onClick={() => setInteraction("")}
                                    >
                                      ×
                                    </button>
                                    <h3>미션 보내기</h3>
                                    {streams.length > 1 && (
                                      <label>
                                        미션 받을 사람　
                                        <select
                                          value={targetId || streamId}
                                          onChange={(e) =>
                                            targetStream(e.target.value)
                                          }
                                        >
                                          {streams.map((s) => (
                                            <option
                                              key={s.streamId}
                                              value={s.streamId}
                                            >
                                              {s.publisher.name}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                    )}
                                    {form(
                                      "미션 제안",
                                      ["text|미션"],
                                      async (b) => {
                                        await api(43, L, {
                                          ...b,
                                          streamId: targetId || streamId,
                                        });
                                        setInteraction("");
                                      },
                                    )}
                                  </div>
                                )}
                              {!edit && !replay && interaction === "실제" && (
                                <Sheet
                                  title={
                                    (primary?.publisher.name ?? "방송인") +
                                    "님에게 후원하기"
                                  }
                                  close={() => setInteraction("")}
                                >
                                  <div className="giveTabs">
                                    <button
                                      onClick={() => setInteraction("응원")}
                                    >
                                      가상 후원
                                    </button>
                                    <button aria-pressed>실제 후원</button>
                                  </div>
                                  {creatorUrl ? (
                                    <>
                                      <p>
                                        인증된 방송인의 외부 후원 페이지에서
                                        금액과 메시지를 입력해 주세요.
                                      </p>
                                      <a
                                        href={creatorUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                      >
                                        후원 페이지 열기 ↗
                                      </a>
                                    </>
                                  ) : (
                                    <p>
                                      이 방송인은 등록된 후원 페이지가 없어요.
                                    </p>
                                  )}
                                </Sheet>
                              )}
                              {!edit && !replay && interaction === "응원" && (
                                <div className="missionSheet">
                                  <button
                                    className="exitWire"
                                    onClick={() => setInteraction("")}
                                  >
                                    ×
                                  </button>
                                  <h3>가상 후원</h3>
                                  <div className="giveTabs">
                                    <button aria-pressed>가상 후원</button>
                                    <button
                                      onClick={() => setInteraction("실제")}
                                    >
                                      실제 후원
                                    </button>
                                  </div>
                                  {form(
                                    "응원",
                                    ["message|응원 메시지"],
                                    async (b) => {
                                      await api(46, L, { ...b, streamId });
                                      setInteraction("");
                                    },
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                          {l && connected && !!currentBroadcast?.items?.length && (
                            <section className="broadcastClips">
                              <div className="rowTitle"><h3>이 방송의 클립</h3>{currentBroadcast.items.length>3&&<button onClick={()=>expand(!expanded)}>{expanded?"접기":"더 보기"}</button>}</div>
                              <Cards items={currentBroadcast.items.slice(0,expanded?30:3)} open={x=>visit(x)}/>
                            </section>
                          )}
                          {source && (
                            <div>
                              {cloud && !import.meta.env.VITE_DIRECT && (
                                <div className="liveOverlayControl">
                                  <div className="pinRow">
                                    공유 화면 위에 표시
                                    {pinSeconds ? (
                                      <button
                                        onClick={() => {
                                          pinAttempt.current++;
                                          countPin(0);
                                          overlayChanging(false);
                                        }}
                                      >
                                        연결 취소
                                      </button>
                                    ) : (
                                      <button
                                        className="pinLive"
                                        disabled={
                                          overlayBusy ||
                                          primary?.state !== "live"
                                        }
                                        onClick={() => {
                                          const kind =
                                            source.stream
                                              .getVideoTracks()[0]
                                              .getSettings().displaySurface ||
                                            target;
                                          void changeOverlay(
                                            overlayMode !== "off"
                                              ? "off"
                                              : kind === "monitor"
                                                ? "screen"
                                                : kind,
                                          );
                                        }}
                                      >
                                        {overlayBusy
                                          ? "연결 중…"
                                          : overlayMode !== "off"
                                            ? "플로팅 끄기"
                                            : "플로팅 켜기"}
                                      </button>
                                    )}
                                  </div>
                                  <small aria-live="polite">
                                    {pinSeconds
                                      ? pinSeconds +
                                        "초 안에 공유 중인 게임 창이나 탭으로 이동하세요."
                                      : overlayMode !== "off"
                                        ? overlayVisible
                                          ? "공유 화면 위에 댓글·응원·그림을 표시 중이에요."
                                          : "공유 화면으로 돌아가면 댓글·응원·그림이 보여요."
                                        : source.stream
                                              .getVideoTracks()[0]
                                              .getSettings().displaySurface ===
                                            "monitor"
                                          ? "기본 모니터 위에 댓글·응원·그림이 표시돼요."
                                          : "켜고 4초 안에 공유한 창이나 탭을 여세요. 그때 맨 앞에 있는 창에 그림과 댓글을 고정해요."}
                                  </small>
                                </div>
                              )}
                              {sound && !source.game && (
                                <p role="alert">
                                  게임 소리가 공유되지 않았어요. 오디오 공유가
                                  가능한 탭이나 전체 화면으로 다시 연결해
                                  주세요.
                                </p>
                              )}
                              {source.game &&
                                btn(
                                  sound ? "게임 소리 끄기" : "게임 소리 켜기",
                                  async () => {
                                    source.game.enabled = !sound;
                                    setSound(!sound);
                                  },
                                )}
                              {source.microphone &&
                                btn(
                                  mic ? "마이크 끄기" : "마이크 켜기",
                                  async () => {
                                    source.microphone!.enabled = !mic;
                                    setMic(!mic);
                                  },
                                )}
                            </div>
                          )}
                          {publishDialog && (
                            <Sheet
                              title="송출할 화면 선택"
                              heading="라이브 시작하기"
                              close={() => publishPanel(false)}
                            >
                              {!host && !edit && (
                                <fieldset className="publishWire">
                                  <legend>송출 정보</legend>
                                  <input
                                    aria-label="방송 제목"
                                    placeholder="라이브 제목"
                                    value={title}
                                    maxLength={80}
                                    onChange={(e) => setTitle(e.target.value)}
                                  />
                                  <input
                                    placeholder="게임 이름"
                                    value={gameName}
                                    maxLength={60}
                                    onChange={(e) =>
                                      setGameName(e.target.value)
                                    }
                                  />
                                </fieldset>
                              )}
                              {(!host || !connected) && (
                                <fieldset>
                                  <legend>공유할 화면</legend>
                                  <div
                                    className="captureOptions"
                                    role="group"
                                    aria-label="공유 대상"
                                  >
                                    {(
                                      Object.keys(
                                        captureSources,
                                      ) as CaptureSource[]
                                    ).map((kind) => (
                                      <button
                                        key={kind}
                                        type="button"
                                        aria-label={captureSources[kind].label}
                                        aria-pressed={target === kind}
                                        disabled={starting}
                                        onClick={() => {
                                          chooseTarget(kind);
                                          showCaptureError("");
                                        }}
                                      >
                                        <Icon
                                          name={captureSources[kind].icon}
                                        />
                                        {captureSources[kind].label}
                                      </button>
                                    ))}
                                  </div>
                                  <p className="captureHint" aria-live="polite">
                                    {captureSources[target].hint}
                                  </p>
                                  <label>
                                    화질{" "}
                                    <select
                                      value={quality}
                                      onChange={(e) =>
                                        setQuality(
                                          e.target
                                            .value as keyof typeof broadcastModes,
                                        )
                                      }
                                    >
                                      {Object.keys(broadcastModes).map((k) => (
                                        <option key={k}>{k}</option>
                                      ))}
                                    </select>
                                  </label>
                                  <label>
                                    <input
                                      type="checkbox"
                                      checked={sound}
                                      onChange={(e) =>
                                        setSound(e.target.checked)
                                      }
                                    />
                                    게임 소리
                                  </label>
                                  <label>
                                    <input
                                      type="checkbox"
                                      checked={mic}
                                      onChange={(e) => setMic(e.target.checked)}
                                    />
                                    마이크
                                  </label>
                                  {!host && (
                                    <label>
                                      <input
                                        type="checkbox"
                                        checked={allowInk}
                                        onChange={(e) =>
                                          allowDrawing(e.target.checked)
                                        }
                                      />
                                      시청자 그림 허용
                                    </label>
                                  )}
                                </fieldset>
                              )}
                              <p className="studioRecordNotice">
                                {import.meta.env.VITE_DIRECT
                                  ? "지원되는 브라우저에서는 시청을 시작한 뒤 최근 120초까지 되감을 수 있어요."
                                  : "브라우저에서 공유를 승인하면 방송이 시작돼요."}
                              </p>
                              {captureError && (
                                <p role="alert" className="captureFail">
                                  {captureError}
                                </p>
                              )}
                              <button
                                type="button"
                                className="startLive"
                                disabled={starting}
                                onClick={async () => {
                                  if (starting || busy.current) return;
                                  startCapture(true);
                                  showCaptureError("");
                                  try {
                                    await connect(live, true);
                                    setPublishDialog(false);
                                  } catch (e) {
                                    const err = e as Error;
                                    showCaptureError(
                                      err.name === "NotAllowedError"
                                        ? "공유가 취소되었거나 권한이 없어요. 화면 공유 권한을 확인하고 다시 선택하세요."
                                        : problem[err.message] ||
                                            err.message ||
                                            "송출에 실패했어요.",
                                    );
                                  } finally {
                                    startCapture(false);
                                  }
                                }}
                              >
                                {starting
                                  ? "화면 연결 중…"
                                  : captureSources[target].label + " 송출하기"}
                              </button>
                            </Sheet>
                          )}
                          {l && !host && !edit && (
                            <button
                              onClick={() => {
                                setLink("");
                                document
                                  .querySelector<HTMLDetailsElement>(
                                    ".roomTools",
                                  )
                                  ?.removeAttribute("open");
                                publishPanel(true);
                              }}
                            >
                              나도 송출하기
                            </button>
                          )}
                          {l && (
                            <>
                              {!connected && <><p>
                                {live?.state === "live" ? "LIVE" : "연결 중"} ·
                                관전자 {live?.viewerCount}
                              </p>
                              <b>
                                {primary?.publisher.name} · {primary?.title} ·{" "}
                                {primary?.gameName}
                              </b></>}
                              {!ending &&
                                !connected &&
                                (host || live?.state === "live") &&
                                btn(
                                  host ? "송출 연결" : "시청하기",
                                  async () =>
                                    host
                                      ? publishPanel(true)
                                      : await connect(live!, false),
                                )}
                              {connected &&
                                btn("연결 해제", async () => {
                                  stop.current();
                                  connecting(false);
                                  setReplay(false);
                                })}
                              {host && (
                                <>
                                  {btn(
                                    streams.length > 1
                                      ? "내 송출 끄기"
                                      : "방송 종료",
                                    async () => {
                                      finishAction.current = async () => {
                                        setEnding(true);
                                        try {
                                          const ended = await api(87, L);
                                          stop.current();
                                          currentId.current = "";
                                          connecting(false);
                                          setReplay(false);
                                          selectStream("");
                                          if (ended.liveEnded)
                                            setLive(undefined);
                                          else {
                                            const fresh = await api(35, L);
                                            setLive((old) =>
                                              old?.liveId !== l
                                                ? old
                                                : fresh.state === "ended"
                                                  ? undefined
                                                  : fresh,
                                            );
                                          }
                                        } finally {
                                          setEnding(false);
                                        }
                                      };
                                      askEnd(true);
                                    },
                                  )}
                                  {btn(
                                    (primary?.drawingEnabled ??
                                      live?.drawingEnabled)
                                      ? "그림 끄기"
                                      : "그림 켜기",
                                    () =>
                                      api(51, L, {
                                        streamId,
                                        enabled: !(
                                          primary?.drawingEnabled ??
                                          live?.drawingEnabled
                                        ),
                                      }),
                                  )}
                                </>
                              )}
                              {edit && (
                                <ClipEditor
                                  key={edit.editId}
                                  edit={edit}
                                  submit={async (body) => {
                                    const saved = await api(55, edit, body);
                                    setJob(saved);
                                    setEdit(undefined);
                                  }}
                                  close={() => {
                                    setEdit(undefined);
                                    void api(54, edit).catch((e) => {
                                      if (e.message !== "EDIT_EXPIRED") fail(e);
                                    });
                                  }}
                                />
                              )}
                              {btn("시청자 목록", async () =>
                                showPeople((await api(39, L)).items),
                              )}
                              {missions
                                .filter(
                                  (m) => !m.streamId || m.streamId === streamId,
                                )
                                .map((m) => (
                                  <article key={m.missionId}>
                                    {m.text} · {m.state}
                                    {host &&
                                      m.state === "pending" &&
                                      ["accept", "reject"].map((decision) => (
                                        <span key={decision}>
                                          {btn(
                                            decision === "accept"
                                              ? "수락"
                                              : "거절",
                                            () =>
                                              api(44, m, {
                                                decision,
                                                version: m.version,
                                              }),
                                          )}
                                        </span>
                                      ))}
                                    {host &&
                                      m.state === "accepted" &&
                                      ["success", "failure"].map((result) => (
                                        <span key={result}>
                                          {btn(
                                            result === "success"
                                              ? "성공"
                                              : "실패",
                                            () =>
                                              api(45, m, {
                                                result,
                                                version: m.version,
                                              }),
                                          )}
                                        </span>
                                      ))}
                                  </article>
                                ))}
                            </>
                          )}
                        </>
                      )}
                    </div>
                    {r && !l && (
                      <aside className="memberPane">
                        <header>
                          멤버
                          <button
                            hidden={!owner}
                            aria-label="친구 초대"
                            onClick={() => setPanel("초대")}
                          >
                            <img
                              src="/design/IconPlus-18.svg"
                              width="16"
                              alt=""
                            />
                          </button>
                        </header>
                        {[true, false].map((online) => {
                          const group = members.filter(
                            (m) =>
                              Boolean(m.user.userId === uid || m.online) === online,
                          );
                          return (
                            <div key={String(online)} hidden={!group.length}>
                              <small>
                                {online ? "온라인" : "오프라인"} {group.length}
                              </small>
                              {group.map((m) => (
                                <button
                                  key={m.user.userId}
                                  onClick={() => detail(m.user)}
                                >
                                  <Face x={m.user} />
                                  <span>
                                    {m.user.name}
                                    <small className={online ? "online" : ""}>
                                      {online ? "접속 중" : "오프라인"}
                                    </small>
                                  </span>
                                </button>
                              ))}
                            </div>
                          );
                        })}
                      </aside>
                    )}
                    <div className="chatwire">
                      <h3 className="liveChatTitle">
                        채팅
                        {l && live?.viewerCount != null && <small>{live.viewerCount}명 시청 중</small>}
                      </h3>
                      <ChatTools
                        deleted={deletedFiles}
                        removeFile={removeFile}
                        locate={(m) =>
                          setChat((old) =>
                            old.some((x) => x.messageId === m.messageId)
                              ? old
                              : [...old, m].sort((a, b) => a.seq - b.seq),
                          )
                        }
                        id={c}
                        room={r}
                        me={me!}
                        rename={(next) => {
                          setMe(next);
                          setMembers((old) =>
                            old.map((m) =>
                              m.user.userId === uid
                                ? { ...m, user: next.user }
                                : m,
                            ),
                          );
                          say(next.user.name + " 님으로 닉네임을 변경했어요.");
                        }}
                        key={c}
                        members={r ? members : [me!, { user: room.peer }]}
                        open={(x) => visit(x)}
                        fail={fail}
                        panel={panel}
                        setPanel={setPanel}
                        newMessage={(m) =>
                          setChat((old) =>
                            old.some((x) => x.messageId === m.messageId)
                              ? old
                              : [...old, m],
                          )
                        }
                      />
                      <div
                        className="history"
                        ref={historyBox}
                        aria-label="대화 내역"
                      >
                        {chat.map((m, i) => (
                          <Fragment key={m.messageId}>
                            {m.createdAt &&
                              (!i ||
                                new Date(
                                  chat[i - 1].createdAt,
                                ).toDateString() !==
                                  new Date(m.createdAt).toDateString()) && (
                                <div className="dayDivider">
                                  <time>
                                    {new Date(m.createdAt).toLocaleDateString(
                                      "ko-KR",
                                      { dateStyle: "long" },
                                    )}
                                  </time>
                                </div>
                              )}
                            <div
                              key={m.messageId}
                              id={m.messageId}
                              className={
                                m.author.userId === uid ? "msg mine" : "msg"
                              }
                            >
                              {!room.peer && m.author.userId !== uid && (
                                <>
                                  <Face x={m.author} />
                                  {userButton(m.author)}
                                </>
                              )}
                              <span>
                                {m.fileId ? (
                                  <Download msg={m} fail={fail} />
                                ) : (
                                  m.text
                                )}
                              </span>
                              {m.createdAt && (
                                <time dateTime={m.createdAt}>
                                  {new Date(m.createdAt).toLocaleTimeString(
                                    "ko-KR",
                                    {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                      hour12: false,
                                    },
                                  )}
                                </time>
                              )}
                              {m.author.userId === uid &&
                                (r ? members.map((a) => a.user) : [room.peer])
                                  .filter(
                                    (u) =>
                                      u &&
                                      u.userId !== uid &&
                                      reads[u.userId] >= m.seq &&
                                      (chat.find(
                                        (n) =>
                                          n.seq > m.seq &&
                                          n.author.userId === uid,
                                      )?.seq ?? Infinity) > reads[u.userId],
                                  )
                                  .map((u) => (
                                    <small key={u.userId}>
                                      {room.peer ? `✓  ${u.name}님이 읽었어요` : `${u.name}님이 읽었습니다`}
                                    </small>
                                  ))}
                              {m.clipId && btn("클립 열기", () => open(m))}
                            </div>
                          </Fragment>
                        ))}
                      </div>
                      {panel === "보내기" && (
                        <div className="liveSend">
                          {!host && (
                            <button
                              onClick={() => {
                                setInteraction("미션");
                                setPanel("");
                              }}
                            >
                              미션 보내기
                              <small>방송 중인 친구에게 미션을 제안해요</small>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setInteraction("응원");
                              setPanel("");
                            }}
                          >
                            가상 후원<small>응원 메시지를 보내요</small>
                          </button>
                          <button onClick={() => setPanel("첨부")}>
                            파일 첨부
                          </button>
                        </div>
                      )}
                      <div className="composer">
                        <button
                          aria-label="첨부"
                          onClick={() =>
                            setPanel(
                              panel === "첨부" || panel === "보내기"
                                ? ""
                                : l && connected
                                  ? "보내기"
                                  : "첨부",
                            )
                          }
                        >
                          <img
                            width="20"
                            src="/design/IconPlus1-52.svg"
                            alt=""
                          />
                        </button>
                        {form("전송", ["text|메시지 보내기"], async (b) => {
                          if (
                            ["/닉네임", "랜덤 닉네임", "/랜덤"].includes(
                              String(b.text).trim(),
                            )
                          ) {
                            setPanel("랜덤 닉네임");
                            return;
                          }
                          const clientEventId = b.clientEventId ?? crypto.randomUUID();
                          const socket = wire.current;
                          if (await socket?.message(b.text, clientEventId)) return;
                          const x = await api(32, C, { ...b, clientEventId });
                          if (socket !== wire.current) return;
                          setChat((old) =>
                            old.some((a) => a.messageId === x.messageId)
                              ? old
                              : [...old, x],
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}

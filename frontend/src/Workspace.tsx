import { useEffect, useState, useRef, useCallback } from "react";
import { request as api, realtime, rtc, type Data } from "./v12";
import { broadcastModes, captureGame, type Capture } from "./capture12";
import { Drawing, type InkEvent } from "./Drawing";
import { Replay } from "./LiveReplay";
import type Hls from "hls.js";
import "./workspace.css";
import { Avatar, Clips, Icon, Lives } from "./Feed";
import "./wireframe.css";
const problem: Record<string, string> = {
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
  NAME_TAKEN: "사용 중인 이름이에요",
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
    <section className="clipEditor12">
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
            await submit({ title, startMs: start, endMs: end });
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
export function Workspace() {
  const [messageQuery, filterMessages] = useState("");
  const createDialog = useRef<HTMLDialogElement>(null);
  const [creating, setCreating] = useState(false);
  const [pin, setPin] = useState("");
  const historyRef = useRef<HTMLDivElement>(null);
  const [focusRoom, focus] = useState(false);
  const [signup, register] = useState(false);
  const [friends, setFriends] = useState<Data[]>([]);
  const [query, search] = useState("");
  const [banner, dismiss] = useState(true);
  const coffee = import.meta.env.VITE_COFFEE_URL;
  const latestRequest = useRef(0);
  const [replay, setReplay] = useState(false);
  const [pending, track] = useState<Data>();
  const [invite, issued] = useState<Data>();
  const [people, showPeople] = useState<Data[]>([]);
  const [profileClips, showClips] = useState<Data[]>([]);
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
  const [quality, setQuality] =
    useState<keyof typeof broadcastModes>("720p 30");
  const [sound, setSound] = useState(true),
    [mic, setMic] = useState(false);
  const [source, setSource] = useState<Capture>();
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
  const uid = me?.user.userId,
    r = room?.roomId,
    c = room?.conversationId,
    l = live?.liveId,
    host = live?.publisher.userId === uid,
    owner = room?.ownerId === uid;
  useEffect(() => {
    if (uid) setPin(localStorage.getItem("plyt.pin." + uid) || "");
  }, [uid]);
  const R = { roomId: r },
    L = { liveId: l },
    C = { conversationId: c },
    H = { clipId: clip?.clip?.clipId };
  useEffect(() => {
    const panel = historyRef.current;
    if (panel && focusRoom) panel.scrollTop = panel.scrollHeight;
  }, [chat.length, focusRoom, messageQuery]);
  const tabs: Record<string, number> = {
    홈: 66,
    인기: 66,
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
              !confirm(
                name +
                  " 연결을 해제하면 다른 기기의 로그인도 종료돼요. 계속할까요?",
              )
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
        {intent === "login" ? name + "로 시작하기" : label}
      </button>
    );
  }
  useEffect(() => {
    const reset = () => authorize(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  function fail(e: any) {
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
          const b = Object.fromEntries(new FormData(f));
          run(async () => {
            await fn(b);
            f.reset();
          });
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
        <button aria-label={label}>
          {label === "전송" ? <Icon name="Send" /> : label}
        </button>
      </form>
    );
  }
  async function refresh(cursor = "") {
    if (!uid) return;
    const requestId = ++latestRequest.current;
    const [a, b] = await Promise.all([
      api(8),
      api(tabs[view], {}, undefined, {
        ...(tabs[view] === 66
          ? { sort: view === "최신" ? "latest" : "popular" }
          : {}),
        ...(cursor ? { cursor } : {}),
      }),
    ]);
    if (requestId !== latestRequest.current) return;
    setHome(a);
    if (view === "친구") setFriends(b.items);
    list((old) => (cursor ? [...old, ...b.items] : b.items));
    more(b.nextCursor);
  }
  useEffect(() => {
    if (!uid) return;
    let active = true;
    api(75)
      .then((x) => {
        if (active) setFriends(x.items);
      })
      .catch(fail);
    return () => {
      active = false;
    };
  }, [uid]);
  function leave() {
    stop.current();
    stop.current = () => {};
    connecting(false);
    setReplay(false);
    setLive(undefined);
    setEdit(undefined);
    filterMessages("");
    setChat([]);
    setMembers([]);
    setMissions([]);
    setRoom(undefined);
  }
  async function enter(x: Data) {
    leave();
    setLink("");
    play(undefined);
    window.scrollTo(0, 0);
    setRoom(x);
    focus(true);
    search("");
    setProfile(undefined);
    if (x.roomId) {
      setMembers((await api(22, x)).items);
      const a = await api(15, x);
      if (a.liveId) setLive(await api(35, a));
    }
    setChat((await api(31, x)).items);
  }
  async function open(x: Data) {
    const a = await api(67, x);
    play(a);
    window.scrollTo(0, 0);
    setComments((await api(69, x)).items);
  }
  async function account(data: Data) {
    setMe(data);
    setPlan((await api(65)).plan);
    if (fragment.has("invite")) {
      await enter(await api(25, {}, { token: fragment.get("invite") }));
      fragment.delete("invite");
    }
    if (
      fragment.has("friend") &&
      confirm(
        "초대자의 프로필을 볼까요? 초대 후 가입한 경우 초대자를 팔로우합니다.",
      )
    ) {
      const z = await api(77, {}, { token: fragment.get("friend") });
      setProfile(await api(78, { userId: z.inviterId }));
      fragment.delete("friend");
    }
  }
  useEffect(() => {
    document.title = "PLYT · 라이브와 클립";
    history.replaceState(null, "", "/v1");
    run(async () => {
      try {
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
  }, [uid, view]);
  useEffect(() => {
    if (!uid) return;
    const socket = realtime(
      { personal: uid, conversation: c, live: l },
      ({ type, payload: p }) => {
        if (type === "room.deleted" && p.roomId === r) leave();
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
            const rows = (await api(31, C)).items;
            setChat((old) =>
              [
                ...new Map(
                  [...rows, ...old].map((m: Data) => [m.messageId, m]),
                ).values(),
              ].sort((a, b) => a.seq - b.seq),
            );
          });
        if (type === "message.created")
          setChat((old) =>
            old.some((m) => m.messageId === p.messageId) ? old : [...old, p],
          );
        if (type === "live.changed" && p.roomId === r) {
          if (p.state === "reconnecting" && watching.current === p.liveId) {
            stop.current();
            connecting(false);
            setReplay(false);
            watching.current = p.liveId;
          }
          if (
            p.state === "live" &&
            watching.current === p.liveId &&
            !video.current?.srcObject &&
            !busy.current
          )
            run(() => connect(p, false));
          if (p.state === "ended") {
            stop.current();
            connecting(false);
            setReplay(false);
            setLive(undefined);
            setEdit(undefined);
          } else setLive(p);
        }
        if (type === "notification.created" || type === "live.changed")
          run(() => refresh());
        if (type === "mission.changed")
          setMissions((old) => [
            p,
            ...old.filter((x) => x.missionId !== p.missionId),
          ]);
        if (type === "drawing.settings")
          setLive((x) => ({ ...x, drawingEnabled: p.enabled }));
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
            () => paint.current({ remove: p.strokeId }),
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
        if (type === "effect.play" && p.effect !== "custom")
          paint.current({
            effect: p.effect === "ink" ? "먹물" : "돌",
            at: { x: 0.5, y: 0.5 },
          });
        if (type === "cheer.created")
          say(p.sender.name + " · " + (p.message || "응원합니다!"));
        if (type === "clip.job")
          setJob((old) => (old?.jobId === p.jobId ? p : old));
        if (type === "error") say(p.message);
      },
    );
    wire.current = socket;
    return () => socket.stop();
  }, [uid, c, l, view]);
  useEffect(() => {
    if (l) run(async () => setMissions((await api(42, L)).items));
  }, [l]);
  useEffect(() => {
    if (chat.length && c)
      run(() => api(33, C, { lastReadSeq: chat.at(-1)!.seq }));
  }, [chat, c]);
  useEffect(() => {
    if (!job) return;
    if (job.status === "ready") {
      say("내 클립에 저장했어요");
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
  async function connect(existing: Data | undefined, publish: boolean) {
    if (busy.current) return;
    busy.current = true;
    let input: Capture | undefined;
    let created: Data | undefined;
    const element = video.current!;
    try {
      if (publish) input = await captureGame(sound, mic, quality);
      if (!element.isConnected) {
        input?.close();
        return;
      }
      const x = existing ?? (created = await api(34, R));
      setLive(x);
      const close = await rtc(x.liveId, publish, element, input?.stream, () => {
        stop.current();
        connecting(false);
        setReplay(false);
        say("연결이 끊겼어요. 다시 연결해 주세요.");
      });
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
        input?.close();
        setSource(undefined);
        close();
      };
      connecting(true);
      if (input)
        input.stream.getVideoTracks()[0].onended = () => {
          stop.current();
          connecting(false);
          setReplay(false);
          run(() => api(41, x));
        };
    } catch (e) {
      input?.close();
      if (created) await api(41, created).catch(() => {});
      throw e;
    } finally {
      busy.current = false;
    }
  }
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
  function showProfile(a: Data) {
    run(async () => {
      play(undefined);
      window.scrollTo(0, 0);
      setProfile(await api(78, a));
      showClips((await api(79, a)).items);
    });
  }
  const userButton = (a: Data) => (
    <button onClick={() => showProfile(a)}>{a.name}</button>
  );
  function navigate(tab: string) {
    focus(false);
    go(tab);
    search("");
    play(undefined);
    setProfile(undefined);
    showPeople([]);
    window.scrollTo(0, 0);
  }
  const match = (value: string) =>
    value?.toLowerCase().includes(query.trim().toLowerCase());
  const filtered = rows.filter(
    (x) =>
      !query.trim() ||
      [x.title, x.author?.name, x.user?.name, x.peer?.name, x.kind].some(match),
  );
  const clipGrid = (items: Data[]) => (
    <Clips
      items={items}
      open={(x) => run(() => open(x))}
      profile={showProfile}
    />
  );
  const currentIndex = clip
    ? filtered.findIndex((x) => x.clipId === clip.clip.clipId)
    : -1;
  const community = ["최신", "인기", "팔로잉"].includes(view);
  const isHome = view === "홈";
  const tab = (name: string, label = name, icon?: string) => (
    <button
      key={name}
      aria-pressed={view === name && !profile}
      onClick={() => navigate(name)}
    >
      {icon && <Icon name={icon} />}
      {label}
    </button>
  );
  return (
    <main className="v12">
      {uid && (
        <header className="top">
          <button className="brand" onClick={() => navigate("홈")}>
            PLYT
          </button>
          <div className="desktopTabs">
            {tab("홈")}
            {tab("최신", "커뮤니티")}
            {tab("친구")}
            {tab("내 클립")}
          </div>
          <input
            type="search"
            placeholder="클립, 친구 검색"
            aria-label="클립, 친구 검색"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              focus(false);
              setProfile(undefined);
            }}
          />
          <button
            aria-label={"알림 " + (home.unreadCount || 0)}
            onClick={() => navigate("알림")}
          >
            <Icon name="Bell" />
            {home.unreadCount || ""}
          </button>
          <button aria-label="내 프로필" onClick={() => showProfile(me!.user)}>
            <Avatar user={me!.user} />
          </button>
          <details>
            <summary aria-label="계정 메뉴">
              <Icon name="Ellipsis" />
            </summary>
            <div>
              <a href="/lab">기존 실험실</a>
              {btn("로그아웃", async () => {
                await api(6);
                location.reload();
              })}
            </div>
          </details>
        </header>
      )}
      {banner && coffee && (!uid || (isHome && !room)) && (
        <div className="coffee">
          <Icon name="Coffee" />
          가난한 대학생 개발팀에게 커피 한 잔 후원해 주세요
          {coffee && (
            <a href={coffee} target="_blank" rel="noreferrer">
              커피 후원하기
            </a>
          )}
          <button aria-label="배너 닫기" onClick={() => dismiss(false)}>
            <Icon name="X" />
          </button>
        </div>
      )}
      <p role="status">{note}</p>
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
      {link && (
        <div>
          공유 링크{" "}
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          {btn("복사", () => navigator.clipboard.writeText(link))}
        </div>
      )}
      {!uid && ready && (
        <div className="auth">
          <h1>PLYT</h1>
          <section>
            <h2>{signup ? "회원가입" : "로그인"}</h2>
            {signup
              ? form(
                  "회원가입",
                  [
                    "name|닉네임",
                    "email|가입 이메일",
                    "password|비밀번호 8자 이상",
                  ],
                  async (b) => account((await api(1, {}, b)).me),
                )
              : form(
                  "로그인",
                  ["email|이메일", "password|비밀번호"],
                  async (b) => account((await api(2, {}, b)).me),
                )}
            <p>
              {signup ? "이미 계정이 있나요?" : "계정이 없나요?"}{" "}
              <button onClick={() => register(!signup)}>
                {signup ? "로그인" : "회원가입"}
              </button>
            </p>
            {["kakao", "google"].map((provider) => oauthButton(provider))}
          </section>
        </div>
      )}
      {clip && (
        <section
          className={community && currentIndex >= 0 ? "shortViewer" : ""}
        >
          {community && currentIndex >= 0 && (
            <div className="sectionTitle">
              <button
                disabled={!currentIndex}
                onClick={() => run(() => open(filtered[currentIndex - 1]))}
              >
                이전 숏츠
              </button>
              <button
                disabled={currentIndex + 1 >= filtered.length}
                onClick={() => run(() => open(filtered[currentIndex + 1]))}
              >
                다음 숏츠
              </button>
            </div>
          )}
          <h2>{clip.clip.title}</h2>
          <video controls autoPlay playsInline src={clip.playbackUrl} />
          {uid && (
            <>
              {userButton(clip.clip.author)}
              {btn(
                (clip.clip.liked ? "좋아요 취소 " : "좋아요 ") +
                  clip.clip.likeCount,
                async () => {
                  await api(68, H, { liked: !clip.clip.liked });
                  await open(H);
                  await refresh();
                },
              )}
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
                  {form(
                    "제목 수정",
                    ["title|클립 제목"],
                    async (b) => {
                      await api(59, H, b);
                      await open(H);
                      await refresh();
                    },
                    clip.clip,
                  )}
                  {btn("클립 삭제", async () => {
                    if (confirm("클립을 삭제할까요?")) {
                      await api(60, H);
                      play(undefined);
                      await refresh();
                    }
                  })}
                </>
              )}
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
            </>
          )}
          <button onClick={() => play(undefined)}>닫기</button>
        </section>
      )}
      {uid && (
        <>
          <nav className="mobileTabs">
            {tab("홈", "홈", "mobileHouse")}
            {tab("대화방", "대화", "mobileMessageCircle")}
            {tab("친구", "친구", "mobileUsers")}
            <button onClick={() => showProfile(me!.user)}>
              <Icon name="mobileUser" />내 정보
            </button>
          </nav>
          {people.map((p) => (
            <span key={p.userId}>{userButton(p)}</span>
          ))}
          {people.length > 0 && (
            <button onClick={() => showPeople([])}>목록 닫기</button>
          )}
          <dialog
            ref={createDialog}
            onCancel={(e) => {
              if (creating) e.preventDefault();
            }}
          >
            <div className="sectionTitle">
              <h2>그룹 대화방 만들기</h2>
              <button
                disabled={creating}
                aria-label="닫기"
                onClick={() => createDialog.current?.close()}
              >
                ×
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const element = e.currentTarget;
                const data = new FormData(element);
                if (creating) return;
                setCreating(true);
                run(async () => {
                  try {
                    const { room: created } = await api(
                      14,
                      {},
                      { title: data.get("title") },
                    );
                    createDialog.current?.close();
                    element.reset();
                    const results = await Promise.allSettled(
                      data
                        .getAll("friend")
                        .map((recipientId) =>
                          api(24, created, { recipientId }),
                        ),
                    );
                    await enter(created);
                    await refresh();
                    if (results.some((x) => x.status === "rejected"))
                      say(
                        "일부 친구를 초대하지 못했어요. 친구 목록에서 다시 초대해 주세요.",
                      );
                  } finally {
                    setCreating(false);
                  }
                });
              }}
            >
              <input
                name="title"
                placeholder="대화방 이름"
                aria-label="대화방 이름"
                required
                pattern=".*\S.*"
              />
              {!!friends.length && <small>함께할 친구</small>}
              {friends.map((x) => (
                <label key={x.user.userId}>
                  <Avatar user={x.user} />
                  {x.user.name}
                  <input type="checkbox" name="friend" value={x.user.userId} />
                </label>
              ))}
              <button disabled={creating}>방 만들기</button>
              {note && <p role="alert">{note}</p>}
            </form>
          </dialog>
          <div className="layout">
            <aside>
              <section>
                <div className="sectionTitle">
                  {tab("대화방")}
                  <button
                    aria-label="대화방 만들기"
                    onClick={() => createDialog.current?.showModal()}
                  >
                    <Icon name="Plus" />
                  </button>
                </div>
                {home.recentRooms
                  ?.filter((x: Data) => match(x.title))
                  .sort(
                    (a: Data, b: Data) =>
                      Number(b.roomId === pin) - Number(a.roomId === pin),
                  )
                  .map((x: Data) => (
                    <button
                      className="row"
                      key={x.roomId}
                      onClick={() => run(() => enter(x))}
                    >
                      <span className="roomIcon">
                        <Icon name="Gamepad2" size={22} />
                      </span>
                      <span>
                        {x.title}
                        {x.roomId === pin && <Icon name="Pin" size={14} />}
                        <small>{x.liveId ? "LIVE" : x.lastMessage?.text}</small>
                      </span>
                    </button>
                  ))}
              </section>
              <section>
                <div className="sectionTitle">
                  {tab("친구")}
                  <small>
                    {friends.filter((x) => x.online).length}명 접속 중
                  </small>
                </div>
                {friends
                  .filter((x) => match(x.user.name))
                  .map((x) => (
                    <button
                      className="row"
                      key={x.user.userId}
                      onClick={() => showProfile(x.user)}
                    >
                      <Avatar user={x.user} />
                      <span>
                        {x.user.name}
                        <small className={x.online ? "online" : ""}>
                          {x.online ? "접속 중" : "오프라인"}
                        </small>
                      </span>
                    </button>
                  ))}
              </section>
            </aside>
            <div className={room && focusRoom ? "content focused" : "content"}>
              {room && (
                <button className="backRoom" onClick={() => focus(true)}>
                  대화 중 · {room.title || room.peer?.name}
                </button>
              )}
              {profile && (
                <>
                  <section className="profilePanel">
                    <div className="identity">
                      <Avatar user={profile.user} />
                      <h2>{profile.user.name}</h2>
                      <p>
                        {profile.bio} · 팔로워 {profile.followerCount} · 팔로잉{" "}
                        {profile.followingCount}
                      </p>
                    </div>
                    {profile.user.userId === uid ? (
                      <>
                        <details>
                          <summary>프로필 수정</summary>
                          {form(
                            "프로필 수정",
                            ["name|닉네임", "bio|소개"],
                            async (b) => {
                              setMe(await api(80, {}, b));
                              setProfile(undefined);
                            },
                            { ...me?.user, bio: me?.bio },
                          )}
                        </details>
                        {btn("친구 초대 링크", async () =>
                          setLink((await api(76)).url),
                        )}
                        <details>
                          <summary>계정 설정</summary>
                          <fieldset>
                            <legend>로그인 계정 관리</legend>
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
                            {["google", "kakao"].map((p) =>
                              me?.providers?.includes(p)
                                ? me.providers.length > 1
                                  ? oauthButton(p, "unlink")
                                  : null
                                : oauthButton(p, "link"),
                            )}
                          </fieldset>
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
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const f = new FormData(e.currentTarget);
                              run(async () => track(await api(47, {}, f)));
                            }}
                          >
                            <select name="usage" aria-label="이미지 용도">
                              <option value="avatar">프로필</option>
                              <option value="cheer">응원</option>
                              <option value="win">미션 성공</option>
                              <option value="lose">미션 실패</option>
                              <option value="room">방 이미지</option>
                            </select>
                            <input
                              type="file"
                              required
                              name="file"
                              accept="image/jpeg,image/png,image/webp"
                            />
                            <button>이미지 검수 요청</button>
                          </form>
                          {pending && (
                            <p>
                              {pending.status} · {pending.assetId}
                              {btn("승인 상태 조회", async () =>
                                track(await api(48, pending)),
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
                                    const old = await api(50);
                                    const body: Data = {};
                                    for (const k of ["cheer", "win", "lose"]) {
                                      const id = old[k + "Url"].match(
                                        /([a-f0-9-]{36})\.png$/,
                                      )?.[1];
                                      if (id) body[k + "AssetId"] = id;
                                    }
                                    await api(
                                      49,
                                      {},
                                      {
                                        ...body,
                                        [pending.usage + "AssetId"]:
                                          pending.assetId,
                                      },
                                    );
                                  }
                                  track(undefined);
                                  say("적용했습니다");
                                })}
                            </p>
                          )}
                        </details>
                      </>
                    ) : (
                      <>
                        {btn(
                          profile.following ? "언팔로우" : "팔로우",
                          async () => {
                            await api(72, profile.user, {
                              following: !profile.following,
                            });
                            setProfile(await api(78, profile.user));
                            await refresh();
                          },
                        )}
                        {btn(
                          profile.blocked ? "차단 해제" : "차단",
                          async () => {
                            await api(73, profile.user, {
                              blocked: !profile.blocked,
                            });
                            setProfile(await api(78, profile.user));
                            await refresh();
                          },
                        )}
                        {profile.mutual &&
                          btn("DM 보내기", async () =>
                            enter(
                              await api(
                                30,
                                {},
                                { userId: profile.user.userId },
                              ),
                            ),
                          )}
                      </>
                    )}
                    <button onClick={() => setProfile(undefined)}>닫기</button>
                  </section>
                  <h2>
                    {profile.user.userId === uid ? "내 클립" : "공개 클립"}
                  </h2>
                  {clipGrid(
                    profileClips.filter(
                      (x) => x.author.userId === profile.user.userId,
                    ),
                  )}
                </>
              )}
              <div className="browse">
                <div className="subnav">
                  {community && <h2>공개 숏츠와 클립</h2>}
                  {(community
                    ? ["인기", "최신", "팔로잉"]
                    : ["대화방", "DM", "삭제한 방", "친구"].includes(view)
                      ? ["대화방", "DM", "친구", "삭제한 방"]
                      : []
                  ).map((t) =>
                    tab(t, t === "최신" || t === "인기" ? t + "순" : t),
                  )}
                  {!isHome && btn("새로고침", () => refresh())}
                </div>
                {isHome ? (
                  <>
                    <div className="mobileSwitch">
                      {tab("최신", "커뮤니티")}
                      {tab("내 클립")}
                      {tab("홈", "라이브")}
                    </div>
                    {query.trim() &&
                      friends
                        .filter((x) => match(x.user.name))
                        .map((x) => (
                          <span key={x.user.userId}>{userButton(x.user)}</span>
                        ))}
                    <Lives
                      items={(home.liveFriends || []).filter(
                        (x: Data) => match(x.publisher.name) || match(x.title),
                      )}
                      rooms={home.recentRooms || []}
                      join={(x) => run(async () => enter(await api(15, x)))}
                    />
                    <div className="sectionTitle">
                      <h2>인기 클립</h2>
                      {tab("인기", "더 보기")}
                    </div>
                    {clipGrid(filtered.slice(0, 4))}
                    <h2>친구들의 새로운 클립</h2>
                    {clipGrid(
                      (home.followingClips || [])
                        .filter(
                          (x: Data) => match(x.title) || match(x.author.name),
                        )
                        .slice(0, 4),
                    )}
                  </>
                ) : (
                  <>
                    {!community && (
                      <div className="sectionTitle">
                        <h2>
                          {view === "내 클립"
                            ? "내 클립 보관함"
                            : view === "친구"
                              ? "친구 " + filtered.length + "명"
                              : view}
                        </h2>
                        {view === "친구" && (
                          <button
                            onClick={() =>
                              run(async () => {
                                setLink((await api(76)).url);
                                window.scrollTo(0, 0);
                              })
                            }
                          >
                            <Icon name="UserPlus" /> 친구 초대
                          </button>
                        )}
                      </div>
                    )}
                    {view === "대화방" && (
                      <button onClick={() => createDialog.current?.showModal()}>
                        대화방 만들기
                      </button>
                    )}
                    {!filtered.length && <p>아직 표시할 항목이 없어요.</p>}
                    {clipGrid(filtered.filter((x) => x.clipId))}
                    {filtered
                      .filter((x) => !x.clipId)
                      .map((x, i) => (
                        <article key={x.conversationId || i}>
                          {x.notificationId ? (
                            <>
                              {x.kind} {x.actor && userButton(x.actor)}
                              {x.kind === "roomInvite" &&
                                ["accept", "decline"].map((d) => (
                                  <span key={d}>
                                    {btn(
                                      d === "accept" ? "수락" : "거절",
                                      async () => {
                                        const z = await api(
                                          26,
                                          { invitationId: x.resourceId },
                                          { decision: d },
                                        );
                                        if (z.room) await enter(z.room);
                                      },
                                    )}
                                  </span>
                                ))}
                              {x.kind === "clipReady" &&
                                btn("재생", () =>
                                  open({ clipId: x.resourceId }),
                                )}
                              {!x.readAt &&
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
                                <Avatar user={x.user} />
                                <div>
                                  {userButton(x.user)}
                                  <small className={x.online ? "online" : ""}>
                                    {x.online ? "접속 중" : "오프라인"}
                                  </small>
                                </div>
                                {home.liveFriends
                                  ?.filter(
                                    (a: Data) =>
                                      a.publisher.userId === x.user.userId,
                                  )
                                  .map((a: Data) => (
                                    <button
                                      key={a.liveId}
                                      onClick={() =>
                                        run(async () => enter(await api(15, a)))
                                      }
                                    >
                                      시청하기
                                    </button>
                                  ))}
                                {btn("DM", async () =>
                                  enter(
                                    await api(
                                      30,
                                      {},
                                      { userId: x.user.userId },
                                    ),
                                  ),
                                )}
                              </div>
                              {owner &&
                                btn("방 초대", () =>
                                  api(24, R, { recipientId: x.user.userId }),
                                )}
                            </>
                          ) : (
                            btn(
                              (x.title || x.peer.name) +
                                (x.liveId ? " · LIVE" : ""),
                              () => enter(x),
                            )
                          )}
                        </article>
                      ))}
                    {next && btn("더 보기", () => refresh(next))}
                  </>
                )}
              </div>
              {room && (
                <section id="conversation" className={l ? "broadcast" : ""}>
                  <div className="roomBody">
                    <div className="sectionTitle">
                      <h2>{room.title || room.peer.name}</h2>
                      <input
                        type="search"
                        aria-label="대화 검색"
                        placeholder="대화 검색"
                        value={messageQuery}
                        onChange={(e) => filterMessages(e.target.value)}
                      />
                      <button onClick={leave}>대화 닫기</button>
                    </div>
                    <details>
                      <summary>대화방 관리 · 멤버 {members.length}명</summary>
                      {r && (
                        <button
                          onClick={() => {
                            const id = pin === r ? "" : r;
                            localStorage.setItem("plyt.pin." + uid, id);
                            setPin(id);
                          }}
                        >
                          {pin === r ? "고정 해제" : "대화방 고정"}
                        </button>
                      )}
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
                          {btn("방 삭제", async () => {
                            if (
                              confirm(
                                "방을 삭제할까요? 7일 동안 복구할 수 있어요.",
                              )
                            ) {
                              await api(19, R);
                              leave();
                              await refresh();
                            }
                          })}
                        </>
                      )}
                      {r &&
                        btn("방 탈퇴", async () => {
                          if (confirm("이 방에서 탈퇴할까요?")) {
                            await api(18, R, {});
                            leave();
                            await refresh();
                          }
                        })}
                      {members.map((a) => (
                        <div key={a.user.userId}>
                          {userButton(a.user)} {a.role}
                          {owner && a.user.userId !== uid && (
                            <>
                              {btn("양도", async () => {
                                if (confirm("방장을 양도할까요?"))
                                  await enter(
                                    await api(17, R, { userId: a.user.userId }),
                                  );
                              })}
                              {btn("내보내기", async () => {
                                if (confirm("멤버를 내보낼까요?")) {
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
                    </details>
                    {r && (
                      <>
                        <div
                          className={
                            edit || replay ? "stage12 mini12" : "stage12"
                          }
                          hidden={!l}
                        >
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
                            controls={!replay}
                            muted={host || !!edit}
                          />
                          {connected && !edit && !replay && (
                            <Drawing
                              network
                              video={video.current}
                              emit={ink}
                              listen={listen}
                              locked={!live?.drawingEnabled || !!edit}
                            />
                          )}
                        </div>
                        {(!l || host) && !connected && (
                          <details>
                            <summary>
                              <Icon name="Radio" />
                              라이브 시작하기
                            </summary>
                            <fieldset>
                              <legend>방송 설정</legend>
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
                                  onChange={(e) => setSound(e.target.checked)}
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
                              <p>
                                게임 창이나 전체 화면을 고르고 공유 창에서도
                                오디오를 켜 주세요. 전체 화면은 다른 앱 소리도
                                전달될 수 있어요.
                              </p>
                            </fieldset>
                          </details>
                        )}
                        {source && (
                          <div>
                            {sound && !source.game && (
                              <p role="alert">
                                게임 소리가 공유되지 않았어요. 오디오 공유가
                                가능한 탭이나 전체 화면으로 다시 연결해 주세요.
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
                        {!l ? (
                          btn("라이브 시작", async () =>
                            connect(undefined, true),
                          )
                        ) : (
                          <>
                            <p>
                              {live?.state} · 관전자 {live?.viewerCount}
                            </p>
                            {!connected &&
                              (host || live?.state === "live") &&
                              btn(host ? "송출 연결" : "시청하기", () =>
                                connect(live!, host),
                              )}
                            {connected &&
                              btn("연결 해제", async () => {
                                stop.current();
                                connecting(false);
                                setReplay(false);
                              })}
                            {host && (
                              <>
                                {btn("방송 종료", async () => {
                                  await api(41, L);
                                  stop.current();
                                  setLive(undefined);
                                  connecting(false);
                                  setReplay(false);
                                })}
                                {btn(
                                  live?.drawingEnabled
                                    ? "그림 끄기"
                                    : "그림 켜기",
                                  () =>
                                    api(51, L, {
                                      enabled: !live?.drawingEnabled,
                                    }),
                                )}
                              </>
                            )}
                            {connected &&
                              !edit &&
                              live?.state === "live" &&
                              (replay && video.current ? (
                                <Replay
                                  key={l}
                                  liveId={l}
                                  live={video.current}
                                  host={!!host}
                                  close={() => setReplay(false)}
                                />
                              ) : (
                                btn("다시보기", async () => setReplay(true))
                              ))}
                            {!edit &&
                              btn("클립 만들기", async () => {
                                const snapshot = await api(53, L);
                                setReplay(false);
                                setEdit(snapshot);
                              })}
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
                            {!host &&
                              form("미션 제안", ["text|미션"], (b) =>
                                api(43, L, b),
                              )}
                            {form("응원", ["message|응원 메시지"], (b) =>
                              api(46, L, b),
                            )}
                            {missions.map((m) => (
                              <article key={m.missionId}>
                                {m.text} · {m.state}
                                {host &&
                                  m.state === "pending" &&
                                  ["accept", "reject"].map((decision) => (
                                    <span key={decision}>
                                      {btn(
                                        decision === "accept" ? "수락" : "거절",
                                        () =>
                                          api(44, m, {
                                            decision,
                                            version: m.version,
                                          }),
                                      )}
                                    </span>
                                  ))}
                                {m.author.userId === uid &&
                                  m.state === "accepted" &&
                                  ["success", "failure"].map((result) => (
                                    <span key={result}>
                                      {btn(
                                        result === "success" ? "성공" : "실패",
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
                  <div className="chatBody">
                    <div className="history" ref={historyRef}>
                      {chat
                        .filter(
                          (m) =>
                            !messageQuery ||
                            m.text
                              ?.toLowerCase()
                              .includes(messageQuery.toLowerCase()),
                        )
                        .map((m) => (
                          <div
                            key={m.messageId}
                            className={m.author.userId === uid ? "mine" : ""}
                          >
                            {userButton(m.author)} <span>{m.text}</span>
                            {m.clipId && btn("클립 열기", () => open(m))}
                          </div>
                        ))}
                    </div>
                    {form("전송", ["text|메시지"], async (b) => {
                      const clientEventId = crypto.randomUUID();
                      const socket = wire.current;
                      if (await socket?.message(b.text, clientEventId)) return;
                      const x = await api(32, C, {
                        ...b,
                        clientEventId,
                      });
                      if (socket !== wire.current) return;
                      setChat((old) =>
                        old.some((a) => a.messageId === x.messageId)
                          ? old
                          : [...old, x],
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  );
}

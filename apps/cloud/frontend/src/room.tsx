import {ask} from "./Dialog";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { InkEvent } from "./Drawing";

type Member = { id: string; name: string };
type State = {
  users: Member[];
  host: string;
  enabled: boolean;
  chat: (Member & { text: string })[];
  missions: (Member & { author: string; text: string; state: string })[];
};
const empty: State = {
  users: [],
  host: "",
  enabled: true,
  chat: [],
  missions: [],
};
type Packet = Record<string, unknown>;
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");

export function useRoom(account?: string) {
  const [hash, join] = useState(location.hash.slice(1));
  const key = account ? hash : "";
  const [replay, setReplay] = useState("");
  const [ticket, authenticate] = useState("");
  const [owner, setOwner] = useState(false);
  const [me, setMe] = useState("");
  const [state, set] = useState(empty);
  const [msg, notice] = useState("");
  const [remote, receive] = useState<MediaStream | null>(null);
  const [support, cheer] = useState<{
    name: string;
    text: string;
    image: string;
  } | null>(null);
  const out = useRef<MediaStream | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const ink = useRef<(event: InkEvent) => void>(() => {});
  const listen = useCallback((f: typeof ink.current) => {
    ink.current = f;
    return () => {
      ink.current = () => {};
    };
  }, []);
  const send = useCallback((m: Packet) => {
    if (socket.current?.readyState === 1)
      socket.current.send(JSON.stringify(m));
  }, []);
  const stop = useCallback(() => {
    if (out.current) send({ type: "stop" });
    out.current = null;
  }, [send]);
  useEffect(() => {
    const change = () => join(location.hash.slice(1));
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (!support) return;
    const t = setTimeout(() => cheer(null), 3000);
    return () => clearTimeout(t);
  }, [support]);
  useEffect(() => {
    set(empty);
    setMe("");
    authenticate("");
    receive(null);
    notice("");
    if (!key || (!import.meta.env.DEV && import.meta.env.MODE !== "lan"))
      return;
    if (!/^[\w-]{6,64}$/.test(key)) {
      notice("초대 주소를 확인하세요.");
      return;
    }
    let disposed = false,
      timer = 0,
      retries = 0;
    let clean = () => {};
    function connect() {
      const ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/lab-room",
      );
      socket.current = ws;
      let id = "",
        host = "";
      const peers = new Map<string, RTCPeerConnection>();
      const closeAll = () => {
        peers.forEach((p) => p.close());
        peers.clear();
      };
      function peer(to: string) {
        peers.get(to)?.close();
        const pc = new RTCPeerConnection();
        peers.set(to, pc);
        pc.ontrack = (e) => {
          if (!disposed && e.streams[0]) receive(e.streams[0]);
        };
        pc.onconnectionstatechange = () => {
          if (!disposed && pc.connectionState === "failed")
            notice("영상 연결 실패 · 방에 다시 입장하세요.");
        };
        return pc;
      }
      async function transmit(pc: RTCPeerConnection, to: string) {
        await pc.setLocalDescription();
        if (pc.iceGatheringState !== "complete")
          await new Promise<void>((resolve) => {
            const finish = () => {
              clearTimeout(wait);
              resolve();
            };
            const wait = setTimeout(finish, 2500);
            pc.onicegatheringstatechange = () => {
              if (pc.iceGatheringState === "complete") finish();
            };
          });
        if (peers.get(to) === pc && ws.readyState === 1)
          send({ type: "signal", to, signal: pc.localDescription });
      }
      ws.onopen = () => {
        if (disposed) return;
        retries = 0;
        notice("");
        send({
          type: "join",
          token: sessionStorage.getItem("plyt.http.session"),
          key,
        });
      };
      ws.onmessage = async (ev) => {
        if (disposed) return;
        const m = JSON.parse(ev.data);
        try {
          switch (m.type) {
            case "me":
              setOwner(!!m.owner);
              if (m.roomId && key.startsWith("invite_"))
                history.replaceState(null,"","#"+m.roomId);
              id = m.id;
              setMe(id);
              authenticate(m.ticket);
              setReplay(m.replay);
              break;
            case "state":
              if (host !== m.host) {
                closeAll();
                receive(null);
                host = m.host;
                ink.current({ clear: true });
              }
              set(m);
              if (!m.enabled) ink.current({ clear: true });
              for (const [to, p] of peers)
                if (!m.users.some((u: Member) => u.id === to)) {
                  p.close();
                  peers.delete(to);
                }
              if (id === host && out.current)
                for (const u of m.users as Member[]) {
                  if (u.id === id || peers.has(u.id)) continue;
                  const pc = peer(u.id);
                  for (const track of out.current.getTracks())
                    pc.addTrack(track, out.current);
                  transmit(pc, u.id).catch(() => notice("송출 연결 실패"));
                }
              break;
            case "signal":
              if (m.from === host && m.signal.type === "offer") {
                const pc = peer(host);
                await pc.setRemoteDescription(m.signal);
                await transmit(pc, host);
              } else if (host === id && m.signal.type === "answer")
                await peers.get(m.from)?.setRemoteDescription(m.signal);
              break;
            case "ink":
              ink.current(m.event);
              break;
            case "support":
              cheer(m);
              break;
            case "error":
              notice(m.message);
              if (m.code === "HOST_BUSY") out.current = null;
              break;
          }
        } catch {
          notice("영상 연결 상태를 확인하세요.");
        }
      };
      ws.onclose = (event) => {
        closeAll();
        if (disposed) return;
        out.current = null;
        receive(null);
        setMe("");
        authenticate("");
        set(empty);
        setOwner(false);
        if (event.code === 4403) {
          notice("입장 권한이 없거나 초대가 만료됐습니다. 퇴장된 계정은 재입장할 수 없습니다.");
          return;
        }
        if (event.code === 4401) {
          notice("로그인이 만료됐어요. 다시 로그인하세요.");
          return;
        }
        notice("연결이 끊겨 다시 접속 중입니다. 송출은 직접 다시 시작하세요.");
        timer = window.setTimeout(
          connect,
          Math.min(10000, 500 * 2 ** retries++),
        );
      };
      clean = closeAll;
    }
    connect();
    return () => {
      disposed = true;
      clean();
      clearTimeout(timer);
      out.current = null;
      socket.current?.close();
      socket.current = null;
      cheer(null);
    };
  }, [key, account, send]);
  const broadcast = (s: MediaStream) => {
    if (!me || state.host) return;
    out.current = s;
    send({ type: "host" });
  };
  return {
    key,
    ticket,
    owner,
    replay,
    me,
    state,
    msg,
    notice,
    remote,
    support,
    send,
    stop,
    broadcast,
    listen,
  };
}

export function RoomPanel({ room: r }: { room: ReturnType<typeof useRoom> }) {
  const [image, setImage] = useState("");
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState("");
  async function issue(path: string) {
    const res = await fetch("/api/rooms"+path, {method:"POST",
      headers: {"Content-Type":"application/json", Authorization:"Bearer "+sessionStorage.getItem("plyt.http.session")},
      body:"{}"});
    if(!res.ok) throw Error("ROOM");
    return res.json();
  }
  const { key, me, state: s, send } = r;
  function submit(e: FormEvent<HTMLFormElement>, type: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (type !== "support" && !String(data.text).trim()) return;
    send({ type, ...data, image: type === "support" ? image : undefined });
    form.reset();
    if (type === "support") setImage("");
  }
  async function upload(f: File) {
    try {
      if (
        f.size > 2000000 ||
        !["image/png", "image/jpeg", "image/webp"].includes(f.type)
      )
        throw Error();
      const bmp = await createImageBitmap(f);
      const c = document.createElement("canvas");
      c.width = c.height = 120;
      c.getContext("2d")?.drawImage(bmp, 0, 0, 120, 120);
      bmp.close();
      setImage(c.toDataURL());
    } catch {
      r.notice("2MB 이하 PNG, JPEG, WebP 파일을 선택하세요.");
    }
  }
  if (!import.meta.env.DEV && import.meta.env.MODE !== "lan") return null;
  return (
    <article>
      <h2>함께하는 방 {me ? "· " + s.users.length + "명" : ""}</h2>
      {!key ? (
        <>
        <button onClick={async () => {
          try { location.hash=(await issue("")).roomId; }
          catch { r.notice("로그인과 방송 서버 상태를 확인하세요."); }
        }}>방 만들기</button>
        <form onSubmit={(event) => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("invite")).trim();
          try {
            const url = new URL(value);
            if (url.origin === location.origin && url.pathname === location.pathname &&
                !url.username && !url.password && !url.search &&
                /^#invite_[A-Za-z0-9_-]{32,56}$/.test(url.hash)) {
              location.hash = url.hash;
              return;
            }
          } catch { /* Show the same guidance for incomplete addresses. */ }
          r.notice("이 서버에서 발급한 초대 링크 전체를 붙여 넣어 주세요.");
        }}>
          <input name="invite" required aria-label="받은 초대 링크" placeholder="받은 초대 링크 붙여넣기" autoComplete="off" />
          <button>초대로 입장</button>
        </form>
        {import.meta.env.PLYT_WINDOWS && <small>같은 PC에서 Chrome과 Edge에 서로 다른 계정으로 로그인하세요. 방장이 복사한 링크는 10분 동안 한 번만 쓸 수 있어요.</small>}
        </>
      ) : (
        <>
          <section>
            {me && r.owner && <button
              onClick={async () => {
                try {
                  const invitation=await issue("/"+key+"/invites");
                  const href=location.href.split("#")[0]+"#invite_"+invitation.token;
                  setLink(href);
                  await navigator.clipboard.writeText(href);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                } catch {
                  r.notice("아래 초대 주소를 복사하거나 다시 발급하세요.");
                }
              }}
            >
              {copied ? "복사 완료" : "초대 링크 복사"}
            </button>}
            {me && r.owner && link && <label>10분간 1회 사용
              <input aria-label="초대 주소" readOnly value={link} onFocus={e=>e.target.select()} />
            </label>}
            <button onClick={() => (location.hash = "")}>방 나가기</button>
            {s.users.map((u) => (
              <span key={u.id}>
                {u.name}
                {u.id === me ? " (나)" : ""}
                {u.id === s.host ? " LIVE" : ""}
                {r.owner && u.id !== me && <button onClick={async ()=>{
                  if(await ask(u.name+" 님을 퇴장시키고 재입장을 차단할까요?"))send({type:"kick",id:u.id});
                }}>강제 퇴장</button>}
              </span>
            ))}
          </section>
          {me && (
            <>
              {me === s.host && (
                <button
                  onClick={() => send({ type: "allow", enabled: !s.enabled })}
                >
                  {s.enabled ? "효과 차단" : "효과 허용"}
                </button>
              )}
              <div className="chat" role="log">
                {s.chat.map((c) => (
                  <p key={c.id}>
                    <b>{c.name}</b>　{c.text}
                  </p>
                ))}
              </div>
              <form onSubmit={(e) => submit(e, "chat")}>
                <input
                  name="text"
                  placeholder="메시지"
                  required
                  maxLength={200}
                />
                <button>보내기</button>
              </form>
              {s.host && s.host !== me && (
                <form onSubmit={(e) => submit(e, "mission")}>
                  <input
                    name="text"
                    placeholder="미션 내용"
                    required
                    maxLength={200}
                  />
                  <label>
                    성공{" "}
                    <select name="win">
                      <option>돌</option>
                      <option>먹물</option>
                    </select>
                  </label>
                  <label>
                    실패{" "}
                    <select name="lose">
                      <option>먹물</option>
                      <option>돌</option>
                    </select>
                  </label>
                  <button>미션 제안</button>
                </form>
              )}
              {s.missions.map((m) => (
                <section key={m.id}>
                  {m.name} · {m.text} · {m.state}
                  {(m.state === "대기" && s.host === me
                    ? ["수락", "거절"]
                    : m.state === "수락" && m.author === me
                      ? ["성공", "실패"]
                      : []
                  ).map((state) => (
                    <button
                      key={state}
                      onClick={() => send({ type: "judge", id: m.id, state })}
                    >
                      {state}
                    </button>
                  ))}
                </section>
              ))}
              {s.enabled && (
                <form onSubmit={(e) => submit(e, "support")}>
                  <input name="text" placeholder="응원 메시지" maxLength={70} />
                  <input
                    type="file"
                    aria-label="응원 이미지"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      setImage("");
                      if (e.target.files?.[0]) upload(e.target.files[0]);
                    }}
                  />
                  {image && <img src={image} width="48" alt="응원 미리보기" />}
                  <button>무료 응원</button>
                </form>
              )}
            </>
          )}
        </>
      )}
      <p role="status">{r.msg}</p>
    </article>
  );
}

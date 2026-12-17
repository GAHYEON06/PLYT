import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiFailure, createClient, type Person } from "./client";
const key = "plyt.http.session";
const size = (s: string) => new TextEncoder().encode(s).length;
const errors: Record<string, string> = {
  FORBIDDEN: "방 이름이나 토큰을 확인하세요.",
  JOIN_REQUIRED: "입장이 필요합니다.",
  INVALID_EVENT: "지원하지 않는 이벤트입니다.",
  INVALID_TEXT: "메시지를 확인하세요.",
  REDIS_UNAVAILABLE: "Redis 연결이 끊겼습니다. 자동 재전송하지 않습니다.",
};
type Message = { id: string; room: string; sender: string; text: string };
function Gateway() {
  const ws = useRef<WebSocket | null>(null);
  const [me, identify] = useState("");
  const [status, notice] = useState("");
  const [messages, update] = useState<Message[]>([]);
  const [active, set] = useState(false);
  const [text, write] = useState("");
  function leave() {
    ws.current?.close();
    ws.current = null;
    identify("");
    set(false);
    notice("");
    update([]);
    write("");
  }
  useEffect(
    () => () => {
      ws.current?.close();
      ws.current = null;
    },
    [],
  );
  const attempt = useRef(0);
  useEffect(
    () => () => {
      attempt.current++;
    },
    [],
  );
  async function demo() {
    const n = ++attempt.current;
    notice("WSL 채팅 서버 시작 중…");
    try {
      const response = await fetch("/dev/chat-session", { method: "POST" });
      if (!response.ok) throw Error();
      const token = await response.text();
      if (n === attempt.current) connect("demo", token, "/dev/chat-ws");
    } catch {
      notice("로컬 채팅을 시작할 수 없어요. Linux 빌드와 설정을 확인하세요.");
    }
  }
  function join(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      room = String(form.get("room")).trim();
    attempt.current++;
    connect(room, String(form.get("token")), "/ws");
  }
  function connect(room: string, token: string, path: string) {
    let joined = false;
    if (!room || size(room) > 64 || size(token) < 16) {
      notice("방 이름은 1~64바이트, 토큰은 16바이트 이상입니다.");
      return;
    }
    leave();
    set(true);
    notice("입장 중…");
    const s = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        path,
    );
    ws.current = s;
    s.onopen = () => {
      if (ws.current === s)
        s.send(JSON.stringify({ type: "join", room, token }));
      token = "";
    };
    s.onmessage = (event) => {
      if (ws.current !== s) return;
      let m;
      try {
        m = JSON.parse(event.data);
      } catch {
        return;
      }
      if (m.type === "joined" && m.room === room && m.connectionId) {
        joined = true;
        identify(m.connectionId);
        notice(room + " 입장 완료");
      }
      if (
        joined &&
        m.type === "chat" &&
        m.room === room &&
        typeof m.id === "string" &&
        typeof m.text === "string" &&
        typeof m.sender === "string"
      )
        update((old) =>
          old.some((x) => x.id === m.id) ? old : [...old.slice(-99), m],
        );
      if (m.type === "error") {
        if (!joined || m.code === "FORBIDDEN") leave();
        notice(errors[m.code] || "채팅 오류");
      }
    };
    s.onclose = () => {
      if (ws.current === s) {
        leave();
        notice("채팅 연결 종료 · 다시 입장하세요.");
      }
    };
  }
  return (
    <div>
      <h3>Redis 실시간 채팅</h3>
      {!active ? (
        <form onSubmit={join}>
          <input
            name="room"
            aria-label="서버 방 이름"
            defaultValue="demo"
            required
          />
          <input
            name="token"
            type="password"
            autoComplete="off"
            placeholder="개발용 방 토큰"
            required
          />
          <button>서버 방 입장</button>
          {import.meta.env.DEV && (
            <button type="button" onClick={demo}>
              로컬 서버 방 바로 입장
            </button>
          )}
        </form>
      ) : (
        <button onClick={leave}>서버 방 나가기</button>
      )}
      <p role="status">{status}</p>
      {me && (
        <>
          <div className="chat" aria-live="polite">
            {messages.map((m) => (
              <p key={m.id}>
                <b>{m.sender === me ? "나" : m.sender.slice(-8)}</b>　{m.text}
              </p>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const payload = JSON.stringify({ type: "chat", text });
              if (!text.trim() || size(text) > 2000 || size(payload) > 8192) {
                notice("메시지 길이를 확인하세요. 최대 2,000바이트입니다.");
                return;
              }
              if (ws.current?.readyState === 1) {
                ws.current.send(payload);
                write("");
                notice("");
              }
            }}
          >
            <input
              value={text}
              onChange={(e) => write(e.target.value)}
              placeholder="서버 채팅"
              required
            />
            <span>{size(text)} / 2000 B</span>
            <button>서버 전송</button>
          </form>
        </>
      )}
      <small>
        회원 세션과 별개인 개발용 방입니다. 토큰은 주소와 브라우저 저장소에
        남기지 않습니다.
      </small>
    </div>
  );
}

export function Backend() {
  const [person, user] = useState<Person | null>(null);
  const [error, notice] = useState("");
  const [busy, wait] = useState(true);
  const [signup, mode] = useState(false);
  const [health, mark] = useState<Record<string, string>>({});
  const describe = (e: unknown) =>
    notice(
      e instanceof ApiFailure
        ? e.message + " (" + e.code + ")"
        : "서버 연결을 확인하세요.",
    );
  function refresh() {
    for (const k of ["", "postgres", "redis"] as const) {
      createClient()
        .health(k)
        .then((r) =>
          mark((old) => ({ ...old, [k]: r.ok ? "연결됨" : "응답 오류" })),
        )
        .catch((e) =>
          mark((old) => ({
            ...old,
            [k]: e instanceof ApiFailure ? e.code : "연결 실패",
          })),
        );
    }
  }
  useEffect(() => {
    refresh();
    const token = sessionStorage.getItem(key);
    if (!token) {
      wait(false);
      return;
    }
    createClient("/api", undefined, token)
      .me()
      .then(user)
      .catch((e) => {
        if (e instanceof ApiFailure && e.status === 401)
          sessionStorage.removeItem(key);
        describe(e);
      })
      .finally(() => wait(false));
  }, []);
  async function auth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email")).trim(),
      pw = String(f.get("password")),
      name = String(f.get("name")).trim();
    if (
      size(email) > 254 ||
      size(pw) > 128 ||
      (signup && (!name || size(name) > 80 || size(pw) < 8))
    ) {
      notice(
        "이름 80바이트 이하, 이메일 254바이트 이하, 비밀번호 8~128바이트를 확인하세요.",
      );
      return;
    }
    wait(true);
    notice("");
    try {
      const api = createClient();
      const result = signup
        ? await api.register(name, email, pw)
        : await api.login(email, pw);
      if (!result?.token || !result?.user?.id) throw Error();
      sessionStorage.setItem(key, result.token);
      user(result.user);
    } catch (e) {
      describe(e);
    } finally {
      wait(false);
    }
  }
  async function logout() {
    wait(true);
    notice("");
    try {
      await createClient(
        "/api",
        undefined,
        sessionStorage.getItem(key) ?? "",
      ).logout();
    } catch (e) {
      if (!(e instanceof ApiFailure && e.status === 401))
        notice("이 탭은 로그아웃했지만 서버 세션 종료는 확인되지 않았습니다.");
    } finally {
      sessionStorage.removeItem(key);
      user(null);
      wait(false);
      mode(false);
    }
  }
  return (
    <article>
      <h2>PLYT 서버 연결</h2>
      <section>
        {["", "postgres", "redis"].map((k) => (
          <span key={k}>
            {k || "HTTP"} · {health[k] || "확인 중"}
          </span>
        ))}
        <button onClick={refresh}>상태 확인</button>
      </section>
      {person ? (
        <section>
          <strong>{person.name}</strong> {person.email}
          <button disabled={busy} onClick={logout}>
            로그아웃
          </button>
        </section>
      ) : (
        <form onSubmit={auth}>
          {signup && <input name="name" placeholder="이름" required />}
          <input
            type="email"
            name="email"
            placeholder="이메일"
            autoComplete="username"
            required
          />
          <input
            type="password"
            name="password"
            placeholder="비밀번호"
            autoComplete={signup ? "new-password" : "current-password"}
            required
          />
          <button disabled={busy}>{signup ? "가입하기" : "로그인"}</button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              mode(!signup);
              notice("");
            }}
          >
            {signup ? "로그인으로" : "회원가입"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <Gateway key={person?.id || "anonymous"} />
    </article>
  );
}

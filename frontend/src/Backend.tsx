import { useEffect, useState, type FormEvent } from "react";
import { ApiFailure, createClient, type Person } from "./client";
const key = "plyt.http.session";
const size = (s: string) => new TextEncoder().encode(s).length;
export function Backend({
  person,
  user,
}: {
  person: Person | null;
  user: (p: Person | null) => void;
}) {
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
      location.hash = "";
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
    </article>
  );
}

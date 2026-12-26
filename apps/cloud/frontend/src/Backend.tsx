import { useEffect, useState, type FormEvent } from "react";
import { ApiFailure, createClient, type Person } from "./client";
const native = import.meta.env.PLYT_WINDOWS;
const checks = native ? ([""] as const) : (["", "postgres", "redis"] as const);
const key = "plyt.http.session";
const size = (s: string) => new TextEncoder().encode(s).length;
const labels = { name: "이름", email: "이메일", password: "비밀번호" };
type Field = keyof typeof labels;
type Errors = Partial<Record<Field, string>>;
function validate(field: Field, raw: string, signup: boolean) {
  const value = field === "password" ? raw : raw.trim();
  const bytes = size(value);
  if (field === "name") {
    if (!value) return "이름을 입력해 주세요.";
    if (bytes > 80) return "이름을 80바이트 이하로 줄여 주세요.";
  } else if (field === "email") {
    if (!value) return "이메일을 입력해 주세요.";
    if (bytes > 254) return "이메일을 254바이트 이하로 입력해 주세요.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
      return "올바른 이메일 주소를 입력해 주세요.";
  } else {
    if (!value) return "비밀번호를 입력해 주세요.";
    if (signup && bytes < 8)
      return "비밀번호는 최소 8바이트예요. 영문과 숫자는 한 글자에 1바이트예요.";
    if (bytes > 128) return "비밀번호를 128바이트 이하로 입력해 주세요.";
  }
}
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
  const [errors, setErrors] = useState<Errors>({});
  const fields: Field[] = signup
    ? ["name", "email", "password"]
    : ["email", "password"];
  const [health, mark] = useState<Record<string, string>>({});
  const describe = (e: unknown) =>
    notice(
      e instanceof ApiFailure
        ? e.message + " (" + e.code + ")"
        : "서버 연결을 확인하세요.",
    );
  function refresh() {
    for (const k of checks) {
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
    const issues: Errors = {};
    for (const field of fields)
      issues[field] = validate(field, String(f.get(field)), signup);
    setErrors(issues);
    notice("");
    const first = fields.find((field) => issues[field]);
    if (first) {
      e.currentTarget
        .querySelector<HTMLInputElement>(`[name="${first}"]`)
        ?.focus();
      return;
    }
    wait(true);
    try {
      const api = createClient();
      const result = signup
        ? await api.register(name, email, pw)
        : await api.login(email, pw);
      if (!result?.token || !result?.user?.id) throw Error();
      sessionStorage.setItem(key, result.token);
      setErrors({});
      user(result.user);
    } catch (e) {
      if (e instanceof ApiFailure && signup && e.status === 409)
        setErrors({ email: "이미 가입된 이메일이에요. 로그인해 주세요." });
      else if (e instanceof ApiFailure && e.status === 401)
        notice("이메일 또는 비밀번호가 일치하지 않아요.");
      else if (e instanceof ApiFailure && e.status === 429)
        notice("시도가 너무 많아요. 잠시 후 다시 시도해 주세요.");
      else if (
        e instanceof ApiFailure &&
        e.status === 400 &&
        e.message !== e.code
      )
        notice(e.message);
      else notice("서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.");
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
      <h2>PLYT 서버 연결 {native && "· Windows 로컬"}</h2>
      <section>
        {checks.map((k) => (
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
        <form onSubmit={auth} noValidate style={{ alignItems: "flex-start" }}>
          {fields.map((field) => (
            <div
              key={field}
              style={{
                display: "grid",
                flex: "1 1 190px",
                minWidth: 0,
                gap: 4,
              }}
            >
              <input
                name={field}
                type={field === "name" ? "text" : field}
                autoComplete={
                  field === "email"
                    ? "username"
                    : field === "name"
                      ? "name"
                      : signup
                        ? "new-password"
                        : "current-password"
                }
                placeholder={labels[field]}
                aria-label={labels[field]}
                aria-invalid={!!errors[field]}
                aria-describedby={errors[field] ? "error-" + field : undefined}
                style={{
                  minWidth: 0,
                  borderColor: errors[field] ? "#ff929e" : undefined,
                }}
                required
                readOnly={busy}
                onChange={(e) => {
                  const issue = validate(field, e.currentTarget.value, signup);
                  setErrors((old) => ({ ...old, [field]: issue }));
                  notice("");
                }}
              />
              {errors[field] && (
                <small
                  role="alert"
                  id={"error-" + field}
                  style={{ color: "#ffadb6" }}
                >
                  {errors[field]}
                </small>
              )}
            </div>
          ))}
          <button disabled={busy}>{signup ? "가입하기" : "로그인"}</button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              mode(!signup);
              setErrors({});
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

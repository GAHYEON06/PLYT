import {ask} from "./Dialog";
import { useEffect, useState, useCallback, useRef } from "react";
import { desktop, type Data } from "./v12";

export function DesktopPanel() {
  const [rows, setRows] = useState<Data[]>([]);
  const [code, setCode] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const deadline = useRef(0);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    try {
      const result = await desktop("list");
      if (id === sequence.current) {
        setRows(result.items);
        if (!result.codePending) {
          deadline.current = 0;
          setCode("");
        }
      }
    } catch {
      if (id === sequence.current) warn("기기 상태를 확인할 수 없어요.");
    }
  }, []);
  useEffect(() => {
    void refresh();
    const interval = setInterval(refresh, 3000);
    const clock = setInterval(() => {
      const n = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setSeconds(n);
      if (!n) setCode("");
    }, 500);
    return () => {
      clearInterval(interval);
      clearInterval(clock);
      sequence.current++;
    };
  }, [refresh]);
  async function act(action: "code" | "stop" | "revoke", handle?: string) {
    if (
      action === "revoke" &&
      !await ask("해당 기기의 방송과 로그인을 종료할까요?")
    )
      return;
    working(true);
    warn("");
    try {
      const data = await desktop(action, handle);
      if (action === "code") {
        deadline.current = Date.now() + data.expiresIn * 1000;
        setSeconds(data.expiresIn);
        setCode(data.code);
      }
      await refresh();
    } catch {
      warn("요청을 완료하지 못했어요. 잠시 후 다시 시도하세요.");
    } finally {
      working(false);
    }
  }
  return (
    <section className="desktop12">
      <h2>Windows 송출 기기</h2>
      <p>
        같은 PC에서 Start-PLYT-Capture.cmd를 실행하고 웹 연결 코드를 입력하세요.
        코드는 2분 동안 한 번만 사용할 수 있어요.
      </p>
      <button disabled={busy} onClick={() => act("code")}>
        {code ? "코드 다시 발급" : "연결 코드 발급"}
      </button>
      {code && (
        <p>
          <strong>{code}</strong> · {seconds}초 남음 · 다른 사람에게 공유하지
          마세요.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!rows.length && <p>등록된 기기가 없어요.</p>}
      {rows.map((r) => (
        <div key={r.handle}>
          <p>
            기기 {r.device} ·{" "}
            {r.online ? (r.liveId ? "방송 중" : "연결됨") : "오프라인"} · 효과{" "}
            {r.enabled ? "허용" : "꺼짐"} · 전송 {r.delivered ?? 0}건 · 제외{" "}
            {r.dropped ?? 0}건
          </p>
          <button disabled={!r.online} onClick={() => act("stop", r.handle)}>
            효과 긴급 중지
          </button>
          <button disabled={busy} onClick={() => act("revoke", r.handle)}>
            기기 연결 해제
          </button>
        </div>
      ))}
      <small>
        효과 수신은 송출 앱에서 직접 켤 수 있어요. 연결이 끊기면 다시 꺼져요.
      </small>
    </section>
  );
}

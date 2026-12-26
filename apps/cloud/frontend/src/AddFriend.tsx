import { useState } from "react";
import { Sheet } from "./Details";
import { Face } from "./Wire";
import { request as api, type Data } from "./v12";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export function friendTarget(input: string) {
  const value = input.trim();
  let id = value;
  if (/^https?:/i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return;
    }
    if (
      url.origin !== location.origin ||
      !["/", "/v1", "/v1/"].includes(url.pathname)
    )
      return;
    const hash = new URLSearchParams(url.hash.slice(1));
    const token = hash.get("friend");
    if (
      token &&
      (/^[\w-]{43}$/.test(token) ||
        (uuid.test(token.slice(0, 36)) && uuid.test(token.slice(36))))
    )
      return { token };
    id = hash.get("profile") || "";
  }
  if (uuid.test(id)) {
    return { userId: id.toLowerCase() };
  }
}

export function AddFriend({
  initial,
  uid,
  close,
  refresh,
  viewProfile,
}: {
  initial: string;
  uid: string;
  close: () => void;
  refresh: () => void;
  viewProfile: (user: Data) => void;
}) {
  const [input, setInput] = useState(initial);
  const [person, setPerson] = useState<Data>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const target = friendTarget(input);
  async function submit() {
    if (busy || person?.following) return;
    if (!target)
      return setError(
        "같은 PLYT 서버의 친구 초대 링크 또는 고유 ID를 입력해 주세요.",
      );
    if (target.userId === uid)
      return setError("내 ID로는 친구를 추가할 수 없어요.");
    setBusy(true);
    setError("");
    try {
      if (target.token) {
        // Accepting a link can already follow the inviter for new accounts.
        const accepted = await api(77, {}, { token: target.token });
        // Supabase returns only { done: true } after following a new account's inviter.
        if (!accepted.inviterId) {
          if (!accepted.done) throw Error("INVALID_INVITE");
          refresh();
          close();
          return;
        }
        const inviter = { userId: accepted.inviterId };
        if (!accepted.following) await api(72, inviter, { following: true });
        refresh();
        setPerson(await api(78, inviter));
      } else if (!person) {
        const result = await api(78, target);
        if (result.blocked)
          return setError("차단 관계인 계정은 추가할 수 없어요.");
        setPerson(result);
      } else {
        await api(72, target, { following: true });
        setPerson(await api(78, target));
        refresh();
      }
    } catch (err) {
      const code = (err as Error).message;
      if (
        [
          "INVALID_INPUT",
          "FORBIDDEN",
          "NOT_FOUND",
          "INVITE_EXPIRED",
          "INVALID_INVITE",
        ].includes(code)
      ) {
        setError(
          target.token
            ? "이 서버에서 사용할 수 없는 링크예요. 내 링크이거나 만료된 링크인지 확인해 주세요."
            : "이 서버에서 해당 ID로 추가할 수 있는 사용자를 찾지 못했어요.",
        );
      } else setError("요청을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      title="친구 추가"
      close={() => {
        if (!busy) close();
      }}
    >
      <form
        className="addFriend"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="friend-target">친구 초대 링크 또는 고유 ID</label>
        <input
          id="friend-target"
          type="text"
          autoFocus
          autoComplete="off"
          required
          placeholder="링크 또는 ID 붙여넣기"
          disabled={busy}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setError("");
            setPerson(undefined);
          }}
        />
        {person && (
          <div className="friendMatch">
            <Face x={person.user} />
            <b>{person.user.name}</b>
          </div>
        )}
        {error && <span role="alert">{error}</span>}
        {person?.following ? (
          <>
            <span role="status">
              {person.mutual
                ? "서로 팔로우 중이에요. 친구 목록에서 확인하세요."
                : "팔로잉 중이에요. 상대방도 팔로우하면 친구가 돼요."}
            </span>
            <button type="button" onClick={() => viewProfile(person.user)}>
              프로필 보기
            </button>
          </>
        ) : (
          <>
            <small>서로 팔로우하면 친구 목록에 표시돼요.</small>
            <button className="accent" disabled={busy}>
              {busy
                ? "확인 중…"
                : target?.token
                  ? "초대 수락하고 팔로우"
                  : person
                    ? "팔로우"
                    : "ID로 찾기"}
            </button>
          </>
        )}
      </form>
    </Sheet>
  );
}

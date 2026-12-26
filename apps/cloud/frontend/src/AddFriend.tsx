import { useState } from "react";
import { Sheet } from "./Details";
import { Face } from "./Wire";
import { request as api, type Data } from "./v12";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export function playerName(user: Data) {
  return user.tag ? user.name + "#" + user.tag : user.name;
}

export function friendTarget(input: string) {
  const value = input.trim();
  if (/^.{2,20}#[0-9]{4}$/u.test(value)) return { userId: value };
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
        "닉네임 뒤에 #과 숫자 4자리를 붙여 주세요. 예시 서린#0427",
      );
    if (target.userId === uid)
      return setError("나 자신은 친구로 추가할 수 없어요.");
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
        if (result.user.userId === uid)
          return setError("나 자신은 친구로 추가할 수 없어요.");
        if (result.blocked)
          return setError("차단 관계인 계정은 추가할 수 없어요.");
        setPerson(result);
      } else {
        // Follow the account the user reviewed even if the nickname changes.
        const account = { userId: person.user.userId };
        await api(72, account, { following: true });
        setPerson(await api(78, account));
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
            : "사용자를 찾지 못했어요. 닉네임과 네 자리 태그를 확인해 주세요.",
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
        <label htmlFor="friend-target">닉네임#태그 또는 친구 초대 링크</label>
        <input
          id="friend-target"
          type="text"
          autoFocus
          autoComplete="off"
          required
          placeholder="서린#0427"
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
            <b>{playerName(person.user)}</b>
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
                    : "친구 찾기"}
            </button>
          </>
        )}
      </form>
    </Sheet>
  );
}

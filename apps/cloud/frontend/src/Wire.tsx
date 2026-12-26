import { createPortal } from "react-dom";
import imageProfile from "./plyt-icons/21269-Image.svg";
import shuffle from "./plyt-icons/21269-Shuffle.svg";
import { cloud } from "./supabase";
import coffeeIcon from "./plyt-icons/21213-Coffee.svg";
import closeIcon from "./plyt-icons/21213-X.svg";
import { useEffect, useState, type ReactNode } from "react";
import { request as api, type Data } from "./v12";
const paths = {
  smile: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 14q4 5 8 0M9 9h.1M15 9h.1",
  send: "M22 2 15 22l-4-9-9-4Z M11 13 22 2",
  pin: "M14 3l7 7-4 1-5 5v4l-8-8h4l5-5zM9 15l-6 6",
  eye: "M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  heart: "M12 21 3 12C-2 5 7 1 12 7C17 1 26 5 21 12Z",
  crown: "M3 6l5 5 4-8 4 8 5-5-2 12H5ZM6 21h12",
  image: "M3 3h18v18H3zM3 17l6-6 5 5 3-3 4 4M17 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  more: "M5 12h.1M12 12h.1M19 12h.1",
  coffee:
    "M3 8h14v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5ZM17 9h2a3 3 0 0 1 0 6h-2M6 3v2m4-3v3m4-2v2",
  share:
    "M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 11l8-5M8 13l8 5",
  settings:
    "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM12 2v2m0 16v2M2 12h2m16 0h2",
  home: "M3 10 12 3l9 7v11H3Z M9 21v-8h6v8",
  bell: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4Z M10 20q2 3 4 0",
  play: "M6 3v18l15-9Z",
  plus: "M4 12h16M12 4v16",
  game: "M7 6h10q4 0 5 11-1 5-6-1H8q-5 6-6 1Q3 6 7 6ZM6 11h4M8 9v4m7-1h.5M18 10h.5",
  search: "M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      className="wi"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  );
}
const coffeeMessage = "가난한 대학생 개발팀에게 커피 한 잔 후원해 주세요";
export function CoffeeStrip({
  settings = false,
  compact = false,
}: { settings?: boolean; compact?: boolean } = {}) {
  const [closed, close] = useState(
    () => sessionStorage.getItem("coffee.closed") === "1",
  );
  const [info, show] = useState(false);
  const account = import.meta.env.VITE_TOSS_ACCOUNT?.trim() || "";
  const ready = /^\d{10,14}$/.test(account.replace(/-/g, ""));
  const url = import.meta.env.VITE_COFFEE_URL;
  if (!ready && !/^https:\/\//.test(url || "")) return null;
  const mini = compact || (!settings && closed);
  const button = (
    <button
      className={mini ? "coffeeMini" : undefined}
      aria-label={mini ? "개발팀 커피 후원" : undefined}
      title={mini ? coffeeMessage : undefined}
      type="button"
      onClick={() =>
        ready ? show(true) : window.open(url, "_blank", "noopener,noreferrer")
      }
    >
      {mini ? (
        <>
          <Icon name="coffee" />
          <span>커피 후원</span>
        </>
      ) : (
        "커피 후원하기"
      )}
    </button>
  );
  return (
    <>
      {settings || mini ? (
        button
      ) : (
        <div className="coffeeStrip">
          <img className="figGlyph" src={coffeeIcon} alt="" />
          <span>{coffeeMessage}</span>
          {button}
          <button
            aria-label="배너 닫기"
            onClick={() => {
              close(true);
              sessionStorage.setItem("coffee.closed", "1");
            }}
          >
            <img className="figGlyph" src={closeIcon} alt="" />
          </button>
        </div>
      )}
      {info &&
        createPortal(
          <CoffeeDialog account={account} close={() => show(false)} />,
          document.body,
        )}
    </>
  );
}
function CoffeeDialog({
  account,
  close,
}: {
  account: string;
  close: () => void;
}) {
  const [status, setStatus] = useState<"ready" | "copied" | "manual">("ready");
  useEffect(() => {
    if (status !== "copied") return;
    const timer = setTimeout(() => setStatus("ready"), 2400);
    return () => clearTimeout(timer);
  }, [status]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(account.replace(/-/g, ""));
      setStatus("copied");
    } catch {
      const el = document.getElementById("coffee-account");
      if (el) window.getSelection()?.selectAllChildren(el);
      setStatus("manual");
    }
  }
  return (
    <dialog
      className="coffeePay"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onClose={close}
      aria-labelledby="coffee-heading"
    >
      <div className="coffeeHeading">
        <img src={coffeeIcon} alt="" />
        <h2 id="coffee-heading">개발팀 커피 후원</h2>
        <button
          type="button"
          aria-label="후원창 닫기"
          onClick={(e) => e.currentTarget.closest("dialog")?.close()}
        >
          <img src={closeIcon} alt="" />
        </button>
      </div>
      <p className="coffeeIntro">{coffeeMessage}</p>
      <div className="coffeeBank">
        토스뱅크<strong id="coffee-account">{account}</strong>
      </div>
      <p role="status">
        {status === "manual"
          ? "계좌번호를 직접 선택해 복사해 주세요."
          : "은행 앱에서 받는 분과 금액을 확인해 주세요."}
      </p>
      <button
        className="transferCopy"
        type="button"
        onClick={copy}
        aria-live="polite"
      >
        {status === "copied" ? "복사했어요" : "계좌번호 복사"}
      </button>
    </dialog>
  );
}
import { nickname } from "./discovery";
export function NickField({ initial = "" }: { initial?: string }) {
  const [name, setName] = useState(initial);
  const [hint, setHint] = useState("");
  useEffect(() => {
    const nick = name.trim();
    if (nick.length < 2 || nick === initial) return;
    let active = true;
    const timer = setTimeout(() => {
      api(82, {}, { name: nick })
        .then((r) => {
          if (active)
            setHint(
              r.available
                ? "사용할 수 있는 닉네임이에요."
                : "다른 닉네임을 입력해 주세요.",
            );
        })
        .catch(() => {
          if (active) setHint("잠시 후 다시 확인해 주세요.");
        });
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [name, initial]);
  return (
    <div className="nickField">
      <small>
        닉네임 <span>{name.length}/12</span>
      </small>
      <div>
        <input
          name="name"
          aria-label="닉네임"
          required
          minLength={2}
          maxLength={12}
          placeholder="닉네임"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setHint("");
          }}
        />
        <button
          type="button"
          aria-label="랜덤 닉네임"
          title="랜덤 닉네임"
          onClick={() => {
            setName(nickname());
            setHint("");
          }}
        >
          <img className="figGlyph" src={shuffle} alt="" /> 랜덤 돌리기
        </button>
      </div>
      {hint && (
        <small
          role="status"
          className={hint.startsWith("사용") ? "nickOk" : "nickError"}
        >
          {hint}
        </small>
      )}
    </div>
  );
}
export function Auth({
  profileOnly = false,
  social,
  done,
  fail,
}: {
  profileOnly?: boolean;
  social: ReactNode;
  done: (x: Data) => Promise<void>;
  fail: (e: any) => void;
}) {
  const [step, set] = useState(profileOnly ? 2 : 0),
    [busy, wait] = useState(false),
    [file, choose] = useState<File>(),
    [error, warn] = useState("");
  const [preview, previewUrl] = useState("");
  useEffect(() => {
    if (!file) {
      previewUrl("");
      return;
    }
    const src = URL.createObjectURL(file);
    previewUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return (
    <div className="authwire" data-step={step}>
      <b>PLYT</b>
      <section>
        <h2>{["로그인", "회원가입", "프로필을 만들어주세요"][step]}</h2>
        {step === 2 && (
          <p className="nickHelp">같은 닉네임을 쓸 수 있어요. 숫자 태그 4자리가 자동으로 붙어요.</p>
        )}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const form = new FormData(e.currentTarget);
            const email = String(form.get("email")).trim(),
              password = String(form.get("password")),
              name = String(form.get("name")).trim();
            warn("");
            if (step === 1) {
              if (password !== form.get("confirm"))
                return warn("비밀번호가 일치하지 않아요.");
              if (cloud) {
                wait(true);
                try {
                  const data = await api(1, {}, { email, password });
                  await done(data.me);
                } catch (e) {
                  if ((e as Error).message === "EMAIL_CONFIRMATION_REQUIRED") {
                    set(0);
                    warn("가입한 이메일에서 인증 링크를 열고 로그인해 주세요.");
                  } else fail(e);
                } finally {
                  wait(false);
                }
                return;
              }
              set(2);
              return;
            }
            wait(true);
            try {
              if (step === 2 && !(await api(82, {}, { name })).available) {
                warn("다른 닉네임을 입력해 주세요.");
                return;
              }
              const data = profileOnly
                ? { me: await api(80, {}, { name }) }
                : await api(
                    step ? 1 : 2,
                    {},
                    step ? { name, email, password } : { email, password },
                  );
              if (step && file) {
                try {
                  const fd = new FormData();
                  fd.set("file", file);
                  fd.set("usage", "avatar");
                  let asset = await api(47, {}, fd);
                  for (let i = 0; i < 6 && asset.status === "pending"; i++) {
                    await new Promise((r) => setTimeout(r, 500));
                    asset = await api(48, asset);
                  }
                  if (asset.status === "approved")
                    data.me = await api(80, {}, { avatarId: asset.assetId });
                  else
                    throw Error("프로필 사진을 설정에서 다시 확인해 주세요.");
                } catch (e) {
                  await done(data.me);
                  fail(e);
                  return;
                }
              }
              await done(data.me);
            } catch (e) {
              fail(e);
            } finally {
              wait(false);
            }
          }}
        >
          <fieldset
            style={{
              border: 0,
              margin: 0,
              padding: 0,
              minWidth: 0,
              display: step === 2 ? "none" : "block",
            }}
            disabled={step === 2}
          >
            <input
              required
              name="email"
              type="email"
              autoComplete="email"
              placeholder="이메일"
            />
            <input
              required
              name="password"
              type="password"
              autoComplete={step ? "new-password" : "current-password"}
              minLength={step ? 8 : 1}
              placeholder="비밀번호"
            />
            {step > 0 && (
              <input
                required
                type="password"
                name="confirm"
                autoComplete="new-password"
                placeholder="비밀번호 확인"
              />
            )}
          </fieldset>
          {step === 2 && (
            <>
              <div className="profilePhotoArea">
                <label className="photoWire">
                  <i>
                    {preview ? (
                      <img alt="프로필 미리보기" src={preview} />
                    ) : (
                      <img className="figGlyph" src={imageProfile} alt="" />
                    )}
                  </i>
                  <span>사진 올리기</span>
                  <input
                    hidden
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => choose(e.target.files?.[0])}
                  />
                </label>
                {
                  <button
                    className="clearPhoto"
                    type="button"
                    onClick={() => choose(undefined)}
                  >
                    기본 이미지
                  </button>
                }
              </div>
              <NickField />
            </>
          )}
          {error && <small role="alert">{error}</small>}
          <button disabled={busy}>
            {busy
              ? "잠시만 기다려 주세요"
              : step === 2
                ? "시작하기"
                : step
                  ? "회원가입"
                  : "로그인"}
          </button>
        </form>
        <footer>
          {step === 2
            ? ""
            : step
              ? "이미 계정이 있나요?"
              : "아직 계정이 없나요?"}
          <button
            disabled={busy}
            onClick={() => {
              warn("");
              if (profileOnly) {
                void api(6)
                  .then(() => location.reload())
                  .catch(fail);
                return;
              }
              set(step === 1 ? 0 : 1);
            }}
          >
            {profileOnly
              ? "로그아웃"
              : step === 2
                ? "이전"
                : step
                  ? "로그인"
                  : "회원가입"}
          </button>
        </footer>
        {!step && <div className="socialwire">{social}</div>}
      </section>
    </div>
  );
}
export function Face({ x }: { x: Data }) {
  return (
    <i className="facewire">
      {x.avatarUrl ? <img alt="" src={x.avatarUrl} /> : x.name?.slice(0, 1)}
    </i>
  );
}
export function WireHome({
  home,
  watch,
  popular,
  search,
  open,

  go,
}: {
  home: Data;
  watch: (x: Data, s: string) => void;
  popular: ReactNode;
  search: (q: string) => void;
  open: (x: Data) => void;

  go: (s: string) => void;
}) {
  const clips: Data[] = home.followingClips ?? [];
  const lives: Data[] = (home.liveFriends ?? []).flatMap((l: Data) =>
    l.streams
      .filter((s: Data) => s.state === "live")
      .map((s: Data) => ({ ...s, roomId: l.roomId })),
  );
  return (
    <div className="wirehome">
      {!!home.trendingClips?.length && (
        <nav className="clipTrends" aria-label="실시간 인기 검색">
          <strong>실시간 인기 검색</strong>
          {home.trendingClips.map((title: string, i: number) => (
            <button key={title} onClick={() => search(title)}>
              {i + 1} {title}
            </button>
          ))}
        </nav>
      )}
      <h2>지금 라이브 중인 친구</h2>
      <div className="cardswire livewire">
        {lives.map((x) => (
          <button key={x.streamId} onClick={() => watch(x, x.streamId)}>
            <div className="coverwire">
              <em>LIVE</em>
              <Icon name="game" />
            </div>
            <div className="bywire">
              <Face x={x.publisher} />
              <div>
                <b>{x.title}</b>
                <small>
                  {x.publisher.name} · {x.gameName} {home.liveRooms?.[x.roomId]}
                </small>
              </div>
            </div>
          </button>
        ))}
        {!lives.length && (
          <button className="emptywire" onClick={() => go("친구")}>
            <Icon name="game" />
            지금은 라이브 중인 친구가 없어요<small>친구 목록 보기 ›</small>
          </button>
        )}
      </div>
      <div className="popularHead">
        <h2>인기 클립</h2>
        <button onClick={() => go("최신")}>더 보기 ›</button>
      </div>
      {popular}
      <h2>친구들의 새로운 클립</h2>
      <div className="cardswire clipswire">
        {clips.map((x) => (
          <button key={x.clipId} onClick={() => open(x)}>
            <div className="coverwire">
              {x.thumbnailUrl && <img src={x.thumbnailUrl} alt="" />}
              <Icon name="play" />
              <time>
                {Math.floor(x.durationMs / 60000)}:
                {String(Math.floor(x.durationMs / 1000) % 60).padStart(2, "0")}
              </time>
            </div>
            <b>{x.title}</b>
            <small>
              {x.author?.name} · 조회 {x.viewCount ?? 0} · 좋아요{" "}
              {x.likeCount ?? 0}
            </small>
          </button>
        ))}
        {!clips.length && (
          <button className="emptywire" onClick={() => go("최신")}>
            <Icon name="play" />
            아직 새 클립이 없어요<small>커뮤니티 둘러보기 ›</small>
          </button>
        )}
      </div>
    </div>
  );
}

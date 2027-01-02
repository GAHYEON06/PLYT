import { Cards } from "./Details";
import { createPortal } from "react-dom";
import { promptAction } from "./Dialog";
import { requestReset, changePassword } from "./supabase";
import shuffle from "./plyt-icons/21269-Shuffle.svg";
import { cloud } from "./supabase";
import coffeeIcon from "./plyt-icons/21213-Coffee.svg";
import closeIcon from "./plyt-icons/21213-X.svg";
import { useEffect, useState, type ReactNode } from "react";
import { request as api, type Data } from "./v12";
const paths = {
  target: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  gift: "M2 8h20v4H2zM4 12v9h16v-9M12 8v13M12 8C0 8 7-5 12 8C17-5 24 8 12 8Z",
  pen: "M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4",
  cut: "M9 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 8l13 13M8 16L21 3",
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
  if (closed && !settings && !compact) return null;
  const mini = compact;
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
                : "이미 사용 중인 닉네임이에요. 다른 이름을 입력해주세요.",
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
          aria-invalid={hint.startsWith("이미")}
          placeholder="닉네임을 입력해주세요"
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
            let next = nickname();
            if (next === name) next = nickname();
            setName(next);
            setHint("");
          }}
        >
          <img className="figGlyph" src={shuffle} alt="" /> 랜덤 생성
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
// Preserve the 10 MB picker limit while meeting the media server's 2 MB upload limit.
async function prepareAvatar(file: File) {
  if (
    !/^image\/(jpeg|png)$/.test(file.type) ||
    !file.size ||
    file.size > 10_000_000
  )
    throw Error("IMAGE_SIZE");
  const bitmap = await createImageBitmap(file);
  try {
    if (file.size <= 2_000_000 && bitmap.width * bitmap.height <= 12_000_000)
      return file;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.75, 0.55]) {
      const data = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (data && data.size <= 2_000_000)
        return new File([data], "avatar.jpg", { type: "image/jpeg" });
    }
    throw Error("IMAGE_SIZE");
  } finally {
    bitmap.close();
  }
}
export function Auth({
  profileOnly = false,
  recovery = false,
  social,
  done,
  fail,
}: {
  profileOnly?: boolean;
  recovery?: boolean;
  social: ReactNode;
  done: (x: Data) => Promise<void>;
  fail: (e: any) => void;
}) {
  const [step, set] = useState(recovery ? 4 : profileOnly ? 2 : 0),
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
  const [matches, match] = useState(false);
  async function authError(e: unknown) {
    const message = (e as Error).message;
    if (/EMAIL_TAKEN|already registered|user_already_exists/i.test(message)) {
      warn("이미 가입한 이메일이에요.");
      if (
        await promptAction(
          "이미 가입한 이메일이에요",
          "이 이메일로 로그인할까요?",
          "로그인하기",
        )
      ) {
        set(0);
        warn("");
      }
    } else if (/INVALID_CREDENTIALS|invalid login credentials/i.test(message)) {
      warn("이메일 또는 비밀번호를 다시 확인해 주세요.");
      await promptAction(
        "로그인할 수 없어요",
        "이메일 또는 비밀번호를 다시 확인해 주세요.",
      );
    } else fail(e);
  }
  return (
    <div className="authwire" data-step={step}>
      <b>PLYT</b>
      <section>
        <h2>
          {
            [
              "로그인",
              "회원가입",
              "프로필 생성",
              "비밀번호 찾기",
              "새 비밀번호 설정",
            ][step]
          }
        </h2>
        <form
          onChange={(e) => {
            const f = new FormData(e.currentTarget);
            match(!!f.get("confirm") && f.get("password") === f.get("confirm"));
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const form = new FormData(e.currentTarget);
            const email = String(form.get("email")).trim(),
              password = String(form.get("password")),
              name = String(form.get("name")).trim();
            warn("");
            if (step === 3 || step === 4) {
              wait(true);
              try {
                if (step === 3) {
                  await requestReset(email);
                  set(0);
                  warn("이메일의 재설정 링크를 이 브라우저에서 열어 주세요.");
                } else {
                  if (password !== form.get("confirm"))
                    return warn("비밀번호가 일치하지 않아요.");
                  await changePassword(password);
                  await done(await api(7));
                }
              } catch (err) {
                fail(err);
              } finally {
                wait(false);
              }
              return;
            }
            if (step === 1) {
              if (!form.has("terms")) {
                await promptAction(
                  "약관 동의가 필요해요",
                  "필수 약관에 동의해야 가입할 수 있어요.",
                );
                return;
              }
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
                  } else await authError(e);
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
                warn("이미 사용 중인 닉네임이에요.");
                if (
                  await promptAction(
                    "이미 사용 중인 닉네임이에요",
                    "랜덤 닉네임을 써 볼까요?",
                    "랜덤 돌리기",
                  )
                )
                  document
                    .querySelector<HTMLButtonElement>(
                      ".authwire .nickField button",
                    )
                    ?.click();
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
              await authError(e);
            } finally {
              wait(false);
            }
          }}
        >
          <fieldset hidden={step === 2} disabled={profileOnly}>
            {step !== 4 && (
              <input
                name="email"
                required
                type="email"
                autoComplete="email"
                placeholder="이메일"
              />
            )}
            {step !== 3 && (
              <input
                name="password"
                required
                type="password"
                autoComplete={step ? "new-password" : "current-password"}
                minLength={step ? 8 : 1}
                placeholder="비밀번호"
              />
            )}
            {step !== 0 && step !== 3 && (
              <div className="confirmPassword">
                <input
                  type="password"
                  name="confirm"
                  required
                  autoComplete="new-password"
                  placeholder="비밀번호 확인"
                />
                {matches && (
                  <img src="/design/Check-6.svg" alt="비밀번호 일치" />
                )}
              </div>
            )}
            {step === 1 && (
              <label className="termsCheck">
                <input name="terms" type="checkbox" />
                <span>
                  <a href="/terms.html" target="_blank" rel="noreferrer">
                    이용약관
                  </a>{" "}
                  및{" "}
                  <a href="/privacy.html" target="_blank" rel="noreferrer">
                    개인정보 처리방침
                  </a>{" "}
                  동의 (필수)
                </span>
              </label>
            )}
            {(step === 1 || step === 4) && (
              <small>비밀번호는 8자 이상 입력해 주세요.</small>
            )}
          </fieldset>
          {step === 2 && (
            <>
              <div className="profilePhotoArea">
                <label className="uploadZone">
                  {preview ? (
                    <img src={preview} alt="프로필 미리보기" />
                  ) : (
                    <span>
                      <img src="/design/Download-7.svg" alt="" />
                      이미지 업로드
                    </span>
                  )}
                  <small>JPG, PNG (최대 10MB)</small>
                  <input
                    aria-label="이미지 업로드"
                    className="avatarPicker"
                    type="file"
                    accept="image/png,image/jpeg"
                    disabled={busy}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      wait(true);
                      try {
                        choose(await prepareAvatar(file));
                      } catch {
                        await promptAction(
                          "사진을 올릴 수 없어요",
                          "파일 형식과 용량을 확인해 주세요.",
                        );
                      } finally {
                        wait(false);
                      }
                    }}
                  />
                </label>
                {file && (
                  <button
                    className="clearPhoto"
                    type="button"
                    onClick={() => choose(undefined)}
                  >
                    기본 이미지
                  </button>
                )}
              </div>
              <NickField />
            </>
          )}
          {error && <small role="alert">{error}</small>}
          <button disabled={busy}>
            {busy
              ? "잠시만 기다려 주세요"
              : [
                  "로그인",
                  "회원가입",
                  "시작하기",
                  "재설정 이메일 보내기",
                  "비밀번호 변경",
                ][step]}
          </button>
        </form>
        <footer>
          {step === 1 ? "이미 계정이 있나요?" : ""}
          <button
            disabled={busy}
            onClick={() => {
              warn("");
              match(false);
              if (profileOnly || recovery) {
                void api(6)
                  .then(() => location.reload())
                  .catch(fail);
                return;
              }
              set(step === 2 ? 1 : step ? 0 : 1);
            }}
          >
            {profileOnly || recovery
              ? "로그아웃"
              : step === 2
                ? "이전"
                : step
                  ? "로그인"
                  : "회원가입"}
          </button>
          {!step && (
            <button
              disabled={busy}
              onClick={() => {
                warn("");
                set(3);
              }}
            >
              비밀번호 찾기
            </button>
          )}
        </footer>
        {!step && (
          <div className="socialwire">
            <strong>
              3초만에 PLYT 시작하기!
              <img src="/design/Polygon1-2.svg" alt="" />
            </strong>
            {social}
          </div>
        )}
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
  startGame,
  open,

  go,
}: {
  home: Data;
  watch: (x: Data, s: string) => void;
  popular: ReactNode;
  search: (q: string) => void;
  startGame: (game: string) => void;
  open: (x: Data) => void;

  go: (s: string) => void;
}) {
  const clips: Data[] = home.followingClips ?? [];
  const artwork = new Map([
    ["마인크래프트", "Frame2087331332-11.png"],
    ["리그 오브 레전드", "Frame2087331333-12.png"],
    ["더브 나이트 라이브", "Frame2087331334-13.png"],
    ["로스트 아크", "Frame2087331335-14.png"],
    ["메이플 스토리", "Frame2087331336-15.png"],
  ]);
  const lives: Data[] = (home.liveFriends ?? []).flatMap((l: Data) =>
    l.streams
      .filter(
        (s: Data) => s.state === "live" && s.streamId && s.publisher?.userId,
      )
      .map((s: Data) => ({ ...s, roomId: l.roomId })),
  );
  const counts = new Map<string, number>();
  for (const live of lives) {
    const game = live.gameName?.trim();
    if (game) counts.set(game, (counts.get(game) ?? 0) + 1);
  }
  const games: [string,number][] = home.trending?.length ? home.trending.map((g:Data)=>[g.name,g.count]) : [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <div className="wirehome">
      <h2>지금 라이브 중인 친구</h2>
      <div className="cardswire livewire">
        {lives.slice(0, 5).map((x) => (
          <button key={x.streamId} onClick={() => watch(x, x.streamId)}>
            <div className="coverwire">
              {x.thumbnailUrl && <img src={x.thumbnailUrl} alt="" />}
              <em>LIVE</em>
            </div>
            <div className="bywire">
              <Face x={x.publisher} />
              <div>
                <b>{x.title}</b>
                <small>
                  {[x.publisher.name, x.gameName].filter(Boolean).join(" · ")}
                  {home.liveRooms?.[x.roomId] && (
                    <span className="liveRoomLabel">{home.liveRooms[x.roomId]}</span>
                  )}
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
        <button onClick={() => go("최신")}>더 보기</button>
      </div>
      {popular}
      {games.length > 0 && (
        <div className="gameStrip">
          <div>
            <h2>
              지금 가장
              <br />
              <strong>인기있는 게임</strong>
            </h2>
            <img src="/design/Image1-16.png" alt="" />
          </div>
          {games.map(([name, count]) => (
            <div key={name}>
              <div className="gameArt">
                {artwork.has(name) ? (
                  <img src={"/design/" + artwork.get(name)} alt="" />
                ) : (
                  <strong>{name}</strong>
                )}
                <div>
                  <button onClick={() => search(name)}>
                    핫클립 보러가기 →
                  </button>
                  <button className="accent" onClick={() => startGame(name)}>
                    라이브 시작하기 →
                  </button>
                </div>
              </div>
              <b>{name}</b>
              <small>{home.trending?.length ? "라이브" : "친구 라이브"} {count}개</small>
            </div>
          ))}
        </div>
      )}
      <h2>친구들의 새로운 클립</h2>
      {clips.length > 0 && <Cards items={clips.slice(0, 5)} open={open} />}
      <div className="cardswire clipswire">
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

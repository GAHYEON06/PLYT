import { createRoot } from "react-dom/client";
import { useState } from "react";
import cross from "./plyt-icons/21831-X.svg";
const placeholder = "/design/Camera-29.svg";
import { Face } from "./Wire";
import { request, type Data } from "./v12";

function question(
  text: string,
  entry: boolean,
  title?: string,
  action?: string,
) {
  return new Promise<string | null>((resolve) => {
    const node = document.createElement("div");
    document.body.appendChild(node);
    const root = createRoot(node);
    let done = false;
    function close(value: string | null) {
      if (done) return;
      done = true;
      node.querySelector("dialog")?.close();
      root.unmount();
      node.remove();
      resolve(value);
    }
    const verb =
      action ??
      (title
        ? "확인"
        : ([
            "로그아웃",
            "삭제",
            "내보내기",
            "퇴장",
            "차단",
            "탈퇴",
            "양도",
            "종료",
            "나가기",
          ].find((v) => text.includes(v.slice(0, 2))) ?? "확인"));
    root.render(
      <dialog
        className="plytAsk"
        ref={(el) => {
          if (el && !el.open) el.showModal();
        }}
        aria-labelledby="question"
        onCancel={(e) => {
          e.preventDefault();
          close(null);
        }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            close(
              entry ? String(new FormData(e.currentTarget).get("value")) : "ok",
            );
          }}
        >
          <header>
            <h2 id="question">
              {entry ? "회원 탈퇴" : (title ?? verb + " 확인")}
            </h2>
            <button type="button" aria-label="닫기" onClick={() => close(null)}>
              <img src={cross} alt="" />
            </button>
          </header>
          <p>{text}</p>
          {entry && (
            <input
              name="value"
              aria-label="닉네임"
              required
              placeholder="내 닉네임"
              autoComplete="off"
            />
          )}
          <footer>
            {(!title || action) && (
              <button type="button" onClick={() => close(null)}>
                취소
              </button>
            )}
            <button className="plytAction">{verb}</button>
          </footer>
        </form>
      </dialog>,
    );
  });
}
export const promptAction = async (
  title: string,
  text: string,
  action?: string,
) => (await question(text, false, title, action || undefined)) !== null;
export const ask = async (text: string) =>
  (await question(text, false)) !== null;
export const askName = (text: string) => question(text, true);

export function NewRoom({
  friends,
  selected,
  choose,
  close,
  enter,
}: {
  friends: Data[];
  selected: string[];
  choose: (v: string[]) => void;
  close: () => void;
  enter: (room: Data) => Promise<void>;
}) {
  const [preview, set] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      className="plytAsk"
      aria-label="그룹 대화방 만들기"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const data = new FormData(e.currentTarget);
          const file = data.get("photo") as File;
          const title = String(data.get("title")).trim();
          if (!title) {
            await promptAction(
              "방 이름을 입력해 주세요",
              "이름이 있어야 방을 만들 수 있어요.",
            );
            return;
          }
          wait(true);
          try {
            let imageId;
            if (file?.size) {
              const f = new FormData();
              f.set("usage", "room");
              f.set("file", file);
              let asset = await request(47, {}, f);
              for (let i = 0; i < 15 && asset.status === "pending"; i++) {
                await new Promise((r) => setTimeout(r, 500));
                asset = await request(48, asset);
              }
              if (asset.status !== "approved")
                throw Error("방 이미지를 확인해 주세요.");
              imageId = asset.assetId;
            }
            const data = await request(
              14,
              {},
              { title, imageId, inviteeIds: selected },
            );
            await enter(data.room);
          } catch (e) {
            warn((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <header>
          <h2>그룹 대화방 만들기</h2>
          <button
            disabled={busy}
            aria-label="창 닫기"
            type="button"
            onClick={close}
          >
            <img src={cross} alt="" />
          </button>
        </header>
        <label className="roomPhoto">
          <input
            name="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="방 이미지"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 2000000) {
                e.target.value = "";
                set("");
                warn("이미지는 2MB까지 등록할 수 있어요.");
                return;
              }
              const reader = new FileReader();
              reader.onload = () => set(String(reader.result));
              reader.readAsDataURL(file);
              warn("");
            }}
          />
          {preview ? (
            <img className="previewPhoto" src={preview} alt="방 이미지" />
          ) : (
            <>
              <img src={placeholder} alt="" />
              <span>업로드</span>
              <img
                className="photoPlus"
                src="/design/IconPlus1-30.svg"
                alt=""
              />
            </>
          )}
        </label>
        <label htmlFor="createRoomTitle">대화방 이름</label>
        <input
          id="createRoomTitle"
          name="title"
          aria-label="대화방 이름"
          placeholder="대화방의 이름을 설정해주세요"
          maxLength={80}
        />
        <small>
          대화방 생성 시 PLYT의{" "}
          <a href="/terms.html" target="_blank" rel="noreferrer">
            커뮤니티 지침
          </a>
          에 동의하게 됩니다.
        </small>
        <details className="chooseMembers" open={selected.length > 0}>
          <summary>
            함께할 친구{selected.length ? " · " + selected.length + "/19" : ""}
          </summary>
          <div className="roomChoices">
            {friends.map(({ user, online }) => (
              <label key={user.userId}>
                <input
                  type="checkbox"
                  disabled={
                    selected.length >= 19 && !selected.includes(user.userId)
                  }
                  checked={selected.includes(user.userId)}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...selected, user.userId].slice(0, 19)
                        : selected.filter((i) => i !== user.userId),
                    )
                  }
                />
                <Face x={user} />
                <span>
                  {user.name}
                  <small className={online ? "isOnline" : ""}>
                    {online ? "접속 중" : "오프라인"}
                  </small>
                </span>
              </label>
            ))}
            {!friends.length && (
              <small>방을 만든 뒤 초대 링크로 친구를 부를 수 있어요.</small>
            )}
          </div>
        </details>
        {error && <small role="alert">{error}</small>}
        <button className="plytAction" disabled={busy}>
          {busy ? "만드는 중…" : "방 만들기"}
        </button>
      </form>
    </dialog>
  );
}

import { useState } from "react";
import { Sheet } from "./Details";
import { Icon } from "./Wire";
import type { Data } from "./v12";

export function friendRank(x: Data) {
  return x.live ? 0 : x.online ? 1 : 2;
}

export function friendStatus(x: Data, rooms?: Data) {
  if (!x.live) return x.online ? "접속 중" : "오프라인";
  const name = rooms?.[x.live.roomId] || x.live.roomName || x.live.title;
  return (
    [name, x.live.gameName || x.gameName].filter(Boolean).join(" · ") ||
    "라이브 중"
  );
}

type KakaoSDK = {
  isInitialized(): boolean;
  init(key: string): void;
  Share: { sendDefault(options: Data): void };
};
const kakao = () => (window as Window & { Kakao?: KakaoSDK }).Kakao;
export function InviteFriend({
  url,
  close,
}: {
  url: string;
  close: () => void;
}) {
  const [status, setStatus] = useState("");
  const [fallback, setFallback] = useState(false);
  const key = import.meta.env.VITE_KAKAO_JS_KEY;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("초대 링크를 복사했어요.");
    } catch {
      setStatus("링크를 선택해 직접 복사해 주세요.");
    }
  }
  async function share() {
    try {
      if (key) {
        if (!kakao())
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement("script");
            script.src =
              "https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js";
            script.onload = () => resolve();
            script.onerror = reject;
            document.head.appendChild(script);
          });
        const sdk = kakao()!;
        if (!sdk.isInitialized()) sdk.init(key);
        sdk.Share.sendDefault({
          objectType: "text",
          text: "PLYT로 친구 초대",
          link: { mobileWebUrl: url, webUrl: url },
        });
      } else if (navigator.share) {
        await navigator.share({ title: "PLYT로 친구 초대", url });
      } else setFallback(true);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setFallback(true);
    }
  }
  return (
    <Sheet
      title={fallback ? "카카오톡을 열 수 없어요" : "PLYT로 친구 초대"}
      close={close}
    >
      <div className="inviteBody">
        <p>
          {fallback
            ? "링크를 복사해 직접 보내 보세요."
            : "아직 가입하지 않은 친구에게 링크를 보내세요."}
        </p>
        <div className="friendInviteLink">
          <input
            aria-label="가입 초대 링크"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <button className="accent" onClick={copy}>
            {fallback ? "링크 복사" : "복사"}
          </button>
        </div>
        {!fallback && <button onClick={share}>카카오톡으로 보내기</button>}
        {status && <small role="status">{status}</small>}
      </div>
    </Sheet>
  );
}

export function EmojiPicker({ insert }: { insert?: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="emojiPicker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <button
        type="button"
        aria-label="이모지"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="smile" />
      </button>
      {open && (
        <div>
          {["😀", "😂", "🎮", "👍", "❤️", "🔥"].map((emoji) => (
            <button
              type="button"
              key={emoji}
              onClick={(e) => {
                const input = e.currentTarget.form?.querySelector("input");
                if (!input) return;
                if (insert) insert(emoji);
                else
                  input.setRangeText(
                    emoji,
                    input.selectionStart ?? input.value.length,
                    input.selectionEnd ?? input.value.length,
                    "end",
                  );
                setOpen(false);
                input.focus();
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

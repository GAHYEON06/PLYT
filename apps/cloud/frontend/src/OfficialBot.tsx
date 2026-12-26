import { useState } from "react";
import { Sheet } from "./Details";
import "./official-bot.css";

const topics = [
  "대화방 체험",
  "라이브 체험",
  "샘플 클립",
  "친구 추가 방법",
] as const;
type Topic = (typeof topics)[number];

export function OfficialBot({
  account,
  invite,
  create,
}: {
  account: string;
  invite: () => void;
  create: () => void;
}) {
  const key = "plyt.bot.hidden." + account;
  const [hidden, hide] = useState(() => localStorage.getItem(key) === "1");
  const [open, show] = useState(false);
  const [topic, select] = useState<Topic>();
  const [reply, send] = useState("");
  function toggle() {
    if (hidden) localStorage.removeItem(key);
    else localStorage.setItem(key, "1");
    hide(!hidden);
    show(false);
  }
  if (hidden)
    return (
      <button className="muted" onClick={toggle}>
        공식 봇 다시 표시
      </button>
    );
  return (
    <>
      <article>
        <div className="friendRow">
          <button className="botIdentity" onClick={() => show(true)}>
            <span aria-hidden="true">P</span>
            <span>
              PLYT <b>✓ 공식 BOT</b>
              <small>사용법 안내 · 샘플 체험</small>
            </span>
          </button>
          <button aria-label="공식 봇 DM" onClick={() => show(true)}>
            DM
          </button>
        </div>
      </article>
      {open && (
        <Sheet title="PLYT · 공식 BOT" close={() => show(false)}>
          <div className="botChat">
            <p>
              어서 오세요! 👋 저는 PLYT의 첫 번째 친구예요. 혼자서도 해볼 수
              있는 체험을 골라 보세요.
            </p>
            <div className="botTopics">
              {topics.map((t) => (
                <button
                  key={t}
                  aria-pressed={topic === t}
                  onClick={() => select(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            <div aria-live="polite" key={topic}>
              {topic === "대화방 체험" && (
                <>
                  <p>
                    DEMO · 연습방
                    <br />
                    오늘 같이 한 판 할까요?
                  </p>
                  {reply ? (
                    <>
                      <p className="botReply">{reply}</p>
                      <p>
                        좋아요! 실제 방에서는 초대 링크를 나눠서 같이 플레이할
                        수 있어요.
                      </p>
                    </>
                  ) : (
                    <button onClick={() => send("저도 같이 할래요!")}>
                      저도 같이 할래요!
                    </button>
                  )}
                  <button
                    onClick={() => {
                      show(false);
                      create();
                    }}
                  >
                    새 대화방 만들기
                  </button>
                </>
              )}
              {(topic === "라이브 체험" || topic === "샘플 클립") && (
                <>
                  <p>
                    {topic === "라이브 체험"
                      ? "DEMO · 모의 라이브 — 녹화 영상이 반복돼요."
                      : "DEMO · 랠리 하이라이트 10초"}
                  </p>
                  <video
                    aria-label={topic}
                    src="/rally.mp4"
                    muted
                    playsInline
                    autoPlay
                    controls
                    loop={topic === "라이브 체험"}
                  />
                </>
              )}
              {topic === "친구 추가 방법" && (
                <>
                  <p>
                    친구에게 프로필의 닉네임#태그를 복사해 달라고 하세요. 친구
                    추가에서 검색한 뒤 서로 팔로우하면 친구가 돼요.
                  </p>
                  <button
                    onClick={() => {
                      show(false);
                      invite();
                    }}
                  >
                    친구 추가 열기
                  </button>
                </>
              )}
            </div>
            <small>체험 내용은 다른 사람에게 전송되지 않아요.</small>
            <button className="muted" onClick={toggle}>
              이 기기에서 봇 숨기기
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

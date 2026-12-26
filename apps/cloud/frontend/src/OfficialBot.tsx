import dmIcon from "./plyt-icons/22236-MessageCircle1.svg";
import { EmojiPicker } from "./FriendTools";
import { useState, useRef, useEffect } from "react";
import { Icon } from "./Wire";
import "./official-bot.css";

const topics = [
  "대화방 체험",
  "라이브 체험",
  "샘플 클립",
  "친구 추가 방법",
] as const;
const welcome =
  "어서 오세요! 👋 저는 PLYT의 첫 번째 친구예요.\n혼자서도 해볼 수 있는 체험을 골라 보세요.";
const practice = "오늘 같이 한 판 할까요?";
const answer = "저도 같이 할래요!";
const responses: Record<string, string> = {
  [topics[0]]: practice,
  [topics[1]]: "모의 라이브 · 녹화 영상이 반복돼요.",
  [topics[2]]: "샘플 클립 · 랠리 하이라이트 10초",
  [topics[3]]: "친구의 닉네임#태그를 검색한 뒤 서로 팔로우하면 친구가 돼요.",
  [answer]: "좋아요! 실제 방에서는 초대 링크를 나눠서 같이 플레이할 수 있어요.",
};
const hiddenKey = (account: string) => "plyt.bot.hidden." + account;
export function OfficialBot({
  account,
  open,
}: {
  account: string;
  open: () => void;
}) {
  const [hidden, setHidden] = useState(
    () => localStorage.getItem(hiddenKey(account)) === "1",
  );
  if (hidden)
    return (
      <button
        className="muted"
        onClick={() => {
          localStorage.removeItem(hiddenKey(account));
          setHidden(false);
        }}
      >
        공식 봇 다시 표시
      </button>
    );
  return (
    <article>
      <div className="friendRow">
        <button className="botIdentity" onClick={open}>
          <span aria-hidden="true">P</span>
          <span>
            PLYT <b>✓ 공식 BOT</b>
            <small>사용법 안내 · 샘플 체험</small>
          </span>
        </button>
        <button className="friendDM" aria-label="공식 봇 DM" onClick={open}>
          <img src={dmIcon} alt="" />
          DM
        </button>
      </div>
    </article>
  );
}

type Message = { text: string; time: string; mine?: boolean; topic?: string };
const stamp = () =>
  new Date().toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
export function BotConversation({
  account,
  back,
  invite,
  create,
}: {
  account: string;
  back: () => void;
  invite: () => void;
  create: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>(() => [
    { text: welcome, time: stamp() },
  ]);
  const [draft, edit] = useState("");
  const [tool, setTool] = useState("");
  const [query, search] = useState("");
  const history = useRef<HTMLDivElement>(null);
  const last = messages.at(-1)!;
  useEffect(() => {
    const box = history.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages, tool]);
  function send(value: string) {
    const text = value.trim();
    if (!text) return;
    const topic =
      responses[text] && Object.hasOwn(responses, text)
        ? text
        : /라이브|방송/.test(text)
          ? topics[1]
          : /클립/.test(text)
            ? topics[2]
            : /친구/.test(text)
              ? topics[3]
              : /대화|연습/.test(text)
                ? topics[0]
                : "";
    const time = stamp();
    setMessages((old) => [
      ...old,
      { mine: true, text, time },
      {
        text:
          responses[topic] ??
          "대화방, 라이브, 클립, 친구 추가 중 궁금한 걸 골라 주세요.",
        topic,
        time,
      },
    ]);
    edit("");
    setTool("");
    search("");
  }
  function toggle(name: string) {
    setTool(tool === name ? "" : name);
    search("");
  }
  const visible = messages.filter((m) =>
    m.text.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const options = last.topic === topics[0] ? [answer] : topics;
  return (
    <section className="roomwire directDM botRoom" aria-label="PLYT · 공식 BOT">
      <div className="roomheadwire">
        <button aria-label="대화 닫기" onClick={back}>
          ‹
        </button>
        <i className="botAvatar">P</i>
        <h2>
          PLYT <b>✓ 공식 BOT</b>
          <small>사용법 안내 · 체험 전용</small>
        </h2>
        <button
          aria-label="대화 검색"
          aria-pressed={tool === "search"}
          onClick={() => toggle("search")}
        >
          <Icon name="search" />
        </button>
        <button
          aria-label="대화 메뉴"
          aria-expanded={tool === "menu"}
          onClick={() => toggle("menu")}
        >
          <Icon name="more" />
        </button>
      </div>
      {tool === "search" && (
        <input
          autoFocus
          type="search"
          placeholder="대화 검색"
          aria-label="메시지 검색"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") toggle("search");
          }}
        />
      )}
      {tool === "menu" && (
        <div className="botOptions">
          <button
            onClick={() => {
              localStorage.setItem(hiddenKey(account), "1");
              back();
            }}
          >
            이 기기에서 봇 숨기기
          </button>
        </div>
      )}
      <div className="roomgridwire idlewire">
        <div className="chatwire">
          <div
            className="history"
            ref={history}
            role="log"
            aria-label="공식 봇 대화"
          >
            <div className="dmDate">
              {visible.length ? "오늘" : "검색 결과가 없어요"}
            </div>
            {visible.map((m, index) => (
              <div key={index} className={m.mine ? "msg mine" : "msg"}>
                {!m.mine && (
                  <>
                    <i className="botAvatar facewire">P</i>
                    <strong>PLYT</strong>
                  </>
                )}
                <span>{m.text}</span>
                <time>{m.time}</time>
                {m === last &&
                  (m.topic === topics[1] || m.topic === topics[2]) && (
                    <video
                      aria-label={m.topic}
                      src="/rally.mp4"
                      muted
                      playsInline
                      autoPlay
                      controls
                      loop={m.topic === topics[1]}
                    />
                  )}
              </div>
            ))}
            {!query && tool !== "quick" && (
              <div className="botOptions">
                {last.topic === topics[3] && (
                  <button onClick={invite}>친구 추가 열기</button>
                )}
                {last.topic === answer && (
                  <button onClick={create}>새 대화방 만들기</button>
                )}
                {options.map((t) => (
                  <button key={t} onClick={() => send(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>
          {tool === "quick" && (
            <div className="botOptions">
              {topics.map((t) => (
                <button key={t} onClick={() => send(t)}>
                  {t}
                </button>
              ))}
            </div>
          )}
          <div className="composer">
            <button aria-label="체험 메뉴" onClick={() => toggle("quick")}>
              <Icon name="plus" />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(draft);
              }}
            >
              <input
                placeholder="메시지 보내기"
                aria-label="메시지 보내기"
                value={draft}
                maxLength={500}
                onChange={(e) => edit(e.target.value)}
              />
              <EmojiPicker
                insert={(emoji) => edit((draft + emoji).slice(0, 500))}
              />
              <button aria-label="전송" className="accent">
                <Icon name="send" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}

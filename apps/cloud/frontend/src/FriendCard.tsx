import { useState } from "react";
import { Face } from "./Wire";
import { request as api, type Data } from "./v12";
import { promptAction } from "./Dialog";

export function FriendCard({
  friend,
  rooms,
  close,
  profile,
  watch,
  report,
  run,
  refresh,
  open,
  create,
}: {
  friend: Data;
  rooms: Data[];
  close: () => void;
  profile: () => void;
  watch: () => void;
  report: () => void;
  run: (task: () => Promise<void>) => void;
  refresh: () => Promise<void>;
  open: (room: Data) => Promise<void>;
  create: () => void;
}) {
  const [mode, change] = useState<"profile" | "actions" | "invite">("profile");
  const [busy, wait] = useState(false);
  const { user, live } = friend;
  const broadcast = live?.streams?.find(
    (s: Data) => s.streamId === friend.streamId && s.state === "live",
  );
  function perform(task: () => Promise<void>) {
    if (busy) return;
    wait(true);
    run(async () => {
      try {
        await task();
      } finally {
        wait(false);
      }
    });
  }
  return (
    <div className="friendCard" onClick={(e) => e.stopPropagation()}>
      <header>
        <button
          autoFocus
          onClick={() => {
            close();
            profile();
          }}
        >
          <Face x={user} />
          <span>
            {user.name}
            <small>
              {broadcast
                ? broadcast.gameName || "라이브 중"
                : friend.online
                  ? "접속 중"
                  : "오프라인"}
            </small>
          </span>
        </button>
        <button
          aria-label="친구 더보기"
          aria-expanded={mode !== "profile"}
          onClick={() => change(mode === "profile" ? "actions" : "profile")}
        >
          <img src="/design/IconEllipsis-71.svg" alt="" />
        </button>
      </header>
      {broadcast && (
        <div className="friendLive">
          {broadcast.thumbnailUrl && (
            <img src={broadcast.thumbnailUrl} alt={broadcast.title} />
          )}
          <button
            onClick={() => {
              close();
              watch();
            }}
          >
            <img src="/design/Group-72.svg" alt="" />
            라이브 방송 바로가기
          </button>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const text = String(
            new FormData(e.currentTarget).get("message"),
          ).trim();
          if (!text) return;
          perform(async () => {
            const dm = await api(30, {}, { userId: user.userId });
            await api(32, dm, { text, clientEventId: crypto.randomUUID() });
            close();
            await open(dm);
          });
        }}
      >
        <input
          aria-label="친구에게 메시지 보내기"
          required
          maxLength={1000}
          name="message"
          placeholder={"@" + user.name + " 님께 메시지 보내기"}
        />
        <button disabled={busy} aria-label="메시지 보내기">
          <img src="/design/IconSend-73.svg" alt="" />
        </button>
      </form>
      {mode === "actions" && (
        <div className="friendActions">
          <button onClick={() => change("invite")}>
            <img src="/design/IconPlus1-74.svg" alt="" />
            대화방에 초대하기
          </button>
          <button
            disabled={busy}
            onClick={() =>
              perform(async () => {
                if (
                  await promptAction(
                    user.name + "님을 차단할까요?",
                    "서로의 라이브, 클립, 메시지를 볼 수 없어요.",
                    "차단하기",
                  )
                ) {
                  await api(73, user, { blocked: true });
                  close();
                  await refresh();
                }
              })
            }
          >
            <img src="/design/IconBan-75.svg" alt="" />
            차단하기
          </button>
          <button
            className="danger"
            onClick={() => {
              close();
              report();
            }}
          >
            <img src="/design/IconFlag-76.svg" alt="" />
            신고하기
          </button>
        </div>
      )}
      {mode === "invite" && (
        <div className="friendActions">
          {rooms.map((room) => (
            <button
              key={room.roomId}
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  const { items } = await api(22, room);
                  if (items.some((m: Data) => m.user.userId === user.userId)) {
                    await promptAction(
                      "이미 함께 있는 친구예요",
                      "방 멤버 목록에서 확인할 수 있어요.",
                    );
                    return;
                  }
                  await api(24, room, { recipientId: user.userId });
                  close();
                  await promptAction("초대를 보냈어요", room.title);
                })
              }
            >
              {room.title}
            </button>
          ))}
          <button
            onClick={() => {
              close();
              create();
            }}
          >
            새 대화방 만들기
          </button>
        </div>
      )}
    </div>
  );
}

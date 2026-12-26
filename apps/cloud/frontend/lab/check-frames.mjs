import { createServer } from "vite";
import { chromium } from "@playwright/test";
const v = await createServer({
  server: { host: "127.0.0.1", port: 15337, strictPort: true, hmr: false },
});
await v.listen();
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.routeWebSocket("**/ws/v1", () => {});
  const self = { userId: "u", name: "나" },
    people = ["민지", "도윤", "서연", "지호", "하준"].map((name, i) => ({
      userId: "u" + i,
      name,
    }));
  const rooms = ["금요일 게임방", "대학 동기방", "랭크 같이 할사람"].map(
    (title, i) => ({
      roomId: "r" + i,
      conversationId: "c" + i,
      title,
      lastActivityAt: new Date().toISOString(),
      lastMessage: [
        "다들 오늘 몇 시에 할래?",
        "나중에 같이 하자",
        "사진을 보냈어요",
      ][i],
      unreadCount: [2, 1, 0][i],
    }),
  );
  const lives = people.slice(0, 2).map((publisher, i) => ({
    liveId: "l" + i,
    title: "발로란트",
    roomId: rooms[i].roomId,
    streams: [
      {
        streamId: "s" + i,
        state: "live",
        publisher,
        title: "같이 게임 할 사람",
        gameName: "발로란트",
      },
    ],
  }));
  const friends = people.map((user, i) => ({
    user,
    online: i < 4,
    live: lives[i],
  }));
  const clips = [
    "한판 끝나고 1킬 성공",
    "서폿 모음",
    "역전 각",
    "보스 한 방 컷",
    "우리 레전드판",
    "순간포착",
    "마지막 한 발",
    "명장면",
  ].map((title, i) => ({
    clipId: "clip" + i,
    title,
    author: people[i % 5],
    durationMs: 36000,
    viewCount: 1254,
    likeCount: 44,
    commentCount: 3,
    createdAt: new Date().toISOString(),
  }));
  const dm = { conversationId: "d", peer: people[0] };
  const responses = {
    "/me": { user: self, providers: ["email"], email: "test@example.org" },
    "/home": {
      recentRooms: rooms,
      liveFriends: lives,
      followingClips: clips.slice(0, 4),
    },
    "/friends": { items: friends },
    "/rooms": { items: rooms },
    "/dms": dm,
    "/feed": { items: clips },
    "/me/clips": { items: clips },
    "/friend-invites": { url: "https://example.test/invite" },
    "/conversations/d/messages": {
      items: [
        {
          messageId: "x1",
          author: people[0],
          text: "오늘 몇 시에 해?",
          createdAt: new Date().toISOString(),
        },
        {
          messageId: "x2",
          author: self,
          text: "9시에 하자!",
          createdAt: new Date().toISOString(),
        },
      ],
    },
  };
  await p.route("**/api/v1/**", (r) => {
    const key = new URL(r.request().url()).pathname.slice(7);
    const user = people.find((x) => key === "/users/" + x.userId) ?? self;
    const data =
      responses[key] ??
      (key.endsWith("/clips")
        ? { items: clips }
        : key.startsWith("/users/")
          ? {
              user,
              totalViews: 78000,
              followerCount: 40,
              followingCount: 29,
              mutual: true,
            }
          : { items: [] });
    return r.fulfill({ json: { ok: true, data } });
  });
  const btn = async (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const snap = async (id) => {
    await p.waitForTimeout(180);
    await p.screenshot({ path: "test-results/app-" + id + ".png" });
    console.log("frame", id);
  };
  await p.addInitScript(() =>
    localStorage.setItem(
      "roomPrefs.u",
      JSON.stringify({ r1: { pin: true }, r0: { visits: 10 } }),
    ),
  );
  await p.goto("http://127.0.0.1:15337/v1");
  await p.locator(".sideItem").first().waitFor();
  const liveCards = p.locator(".wirehome .livewire button");
  await liveCards.first().getByText(/도윤/).waitFor();
  if (
    (await liveCards.first().boundingBox()).width <=
    (await liveCards.nth(1).boundingBox()).width
  )
    throw Error("featured live layout");
  const portrait = await p
    .locator(".wirehome .clipswire .coverwire")
    .first()
    .boundingBox();
  if (!portrait || portrait.height <= portrait.width)
    throw Error("portrait clip");
  await snap(13);
  await btn("내 프로필");
  await snap(76);
  await p.setViewportSize({ width: 390, height: 844 });
  await snap(85);
  await btn("대화");
  await snap(88);
  await p.setViewportSize({ width: 1440, height: 900 });
  await btn("친구");
  await snap(70);
  await btn("친구 초대");
  await snap(71);
  await btn("창 닫기");
  await p.locator(".friendRow").first().getByText("민지").click();
  await snap(72);
  await p.locator(".profileDetail>.exitWire").click();
  await p
    .locator(".sideDetail section")
    .last()
    .locator(".sideItem")
    .first()
    .click({ button: "right" });
  await snap(17);
  await btn("신고하기");
  await snap(18);
  await btn("창 닫기");
  await btn("내 클립");
  await p.locator(".clipMenu summary").first().click();
  await snap(62);
  await btn("커뮤니티");
  await snap(64);
  await btn("친구");
  await p
    .locator(".friendRow")
    .first()
    .getByText("DM", { exact: true })
    .click();
  await snap(73);
  if (errors.length) throw Error(errors.join(","));
} finally {
  await b.close();
  await v.close();
}

import { createClient } from "@supabase/supabase-js";
import { WebSocket } from "ws";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const origin = "https://plyt-iota.vercel.app",
  run = crypto.randomUUID().slice(0, 9);
const db = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const users = [],
  sockets = [],
  logins = [];
let room, browser;
function check({ error, data }) {
  if (error) throw Error(error.message);
  return data;
}
async function call(access, path, method = "GET", body, cookie) {
  const res = await fetch(origin + "/api/v1/" + path, {
    method,
    headers: {
      ...(access ? { Authorization: "Bearer " + access } : {}),
      ...(cookie ? { cookie } : {}),
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: body && JSON.stringify(body),
  });
  const v = await res.json();
  if (!v.ok) throw Error(path + " " + res.status + " " + v.error?.code);
  return { ...v.data, cookie: res.headers.get("set-cookie")?.split(";")[0] };
}
async function account(i) {
  const email = "plyt-test-" + run + i + "@example.com",
    password = crypto.randomUUID() + "Ab9!";
  const { user } = check(
    await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { plyt_run: run },
    }),
  );
  users.push(user.id);
  logins.push({ email, password });
  const login = await call(null, "auth/login", "POST", { email, password });
  assert(login.cookie);
  let { accessToken } = await call(
    null,
    "auth/refresh",
    "POST",
    {},
    login.cookie,
  );
  await call(accessToken, "me", "PATCH", {
    name: "유저" + run.slice(0, 7) + i,
  });
  assert.equal((await call(accessToken, "me")).user.userId, user.id);
  return accessToken;
}

try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--auto-select-tab-capture-source-by-title=PLYT Capture " + run],
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", (e) =>
    console.log("page error", e.message.slice(0, 80)),
  );
  await page.goto(origin + "/v1");
  await page
    .locator("input[type=password]:visible")
    .first()
    .waitFor({ timeout: 12000 });
  await page.screenshot({ path: "test-results/online-login.png" });
  console.log(
    "web login and service worker",
    await page.evaluate(async () => !!(await navigator.serviceWorker.ready)),
  );
  const a = await account(1),
    b = await account(2);
  console.log("login refresh profiles OK");
  room = (await call(a, "rooms", "POST", { title: "PLYT test " + run })).room
    .roomId;
  const invite = await call(a, "rooms/" + room + "/invites", "POST", {});
  assert(invite.url.startsWith(origin + "/#invite="));
  await call(b, "invites/accept", "POST", { token: invite.token });
  const messages = "conversations/" + room + "/messages";
  await call(a, messages, "POST", {
    text: "cloud test",
    clientEventId: crypto.randomUUID(),
  });
  assert.equal((await call(b, messages)).items.at(-1).text, "cloud test");
  console.log("rooms invite chat OK");
  const pages = [];
  for (const credentials of logins) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const tab = await context.newPage();
    pages.push(tab);
    tab.setDefaultTimeout(24000);
    tab.on("response", (r) => {
      if (r.url().startsWith(origin + "/cloud/"))
        console.log("media", new URL(r.url()).pathname, r.status());
    });
    tab.on("pageerror", (e) => console.log("UI", e.message.slice(0, 95)));
    tab.on("websocket", (w) => {
      if (w.url().endsWith("/api/ws"))
        w.on("framereceived", (m) => {
          try {
            const v = JSON.parse(m.payload);
            console.log("WS", v.kind, v.error || "");
          } catch {}
        });
    });
    await tab.goto(origin + "/v1");
    await tab
      .locator("input[type=email]:visible")
      .first()
      .fill(credentials.email);
    await tab
      .locator("input[type=password]:visible")
      .first()
      .fill(credentials.password);
    await tab
      .getByRole("button", { name: "로그인", exact: true })
      .first()
      .click();
    await tab
      .locator(".sideDetail .sideItem:visible").filter({hasText:"PLYT test"})
      .first()
      .click();
  }
  const [publisher, watch] = pages;
  const target = await publisher.context().newPage();
  await target.setViewportSize({ width: 1280, height: 720 });
  await target.setContent(
    `<title>PLYT Capture ${run}</title><style>body{margin:0;background:radial-gradient(ellipse at 75% 5%,#4e386d,transparent 65%),#101222;color:white;font:26px system-ui;padding:155px 100px}b{font-size:74px;color:#fcfe81}p{color:#bcb9d8}i{display:block;background:#fb6e74;width:14px;height:14px;border-radius:50%;position:absolute;bottom:50px;animation:slide 4s infinite alternate linear}@keyframes slide{from{left:10%}to{left:90%}}</style><b>PLYT</b><p>브라우저 탭 공유 테스트</p><i></i>`,
  );
  await publisher.bringToFront();
  await publisher
    .locator(".roomheadwire")
    .getByText("라이브 시작하기", { exact: true })
    .click();
  const sheet = publisher.locator('[aria-label="송출할 화면 선택"]');
  await sheet.getByRole("button", { name: "브라우저 탭", exact: true }).click();
  for (const name of ["게임 소리", "마이크"])
    await sheet.getByRole("checkbox", { name }).uncheck();
  await sheet.getByText("브라우저 탭 송출하기", { exact: true }).click();
  await publisher.getByText("클립 녹화", { exact: true }).first().waitFor();
  const surface = await publisher
    .locator(".stage12 video")
    .first()
    .evaluate(
      (v) => v.srcObject.getVideoTracks()[0].getSettings().displaySurface,
    );
  assert.equal(surface, "browser");
  console.log("real tab capture", surface);
  await watch.reload();
  await watch
    .locator(".sideDetail .sideItem:visible").filter({hasText:"PLYT test"})
    .first()
    .click();
  await watch
    .getByRole("button", { name: "시청하기", exact: true })
    .first()
    .click();
  await watch.waitForFunction(() => {
    const v = document.querySelector(".stage12 video");
    return v?.videoWidth > 0 && v.currentTime > 0.4;
  });
  console.log(
    "decoded",
    await watch
      .locator(".stage12 video")
      .first()
      .evaluate((v) => [v.videoWidth, v.videoHeight, v.currentTime]),
  );

  const active = (await call(a, "rooms/" + room)).liveId;
  const sid = (await call(a, "lives/" + active)).streams[0].streamId;
  const mobile = new WebSocket("wss://plyt-iota.vercel.app/api/ws");
  sockets.push(mobile);
  const seen = [];
  const sendPacket = (type, payload) =>
    mobile.send(JSON.stringify({ type, payload }));
  mobile.on("open", () =>
    mobile.send(JSON.stringify({ type: "session.auth", token: a })),
  );
  mobile.on("message", (raw) => {
    const e = JSON.parse(raw);
    if (e.type === "session.ready") {
      sendPacket("subscription.add", {
        topic: "conversation",
        resourceId: room,
      });
      sendPacket("subscription.add", { topic: "live", resourceId: active });
    }
    seen.push(e);
  });
  async function received(type) {
    for (let i = 0; i < 100; i++) {
      const e = seen.find((e) => e.type === type);
      if (e) return e.payload;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw Error("Missing mobile event " + type);
  }
  await received("subscription.ready");
  const popup = publisher.context().waitForEvent("page", { timeout: 8000 });
  await publisher.getByText("작은 창으로 보기", { exact: true }).click();
  const pip = await popup;
  await watch.setViewportSize({ width: 390, height: 844 });
  await watch.getByRole("button", { name: "그리기", exact: true }).click();
  const canvas = watch.locator(".stage12 canvas.ink").first();
  const box = await canvas.boundingBox();
  console.log(
    "mobile",
    box,
    await canvas.evaluate((el) => getComputedStyle(el).pointerEvents),
  );
  await watch.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.7);
  await watch.mouse.down();
  for (let i = 0; i <= 32; i++)
    await watch.mouse.move(
      box.x + box.width * (0.2 + i * 0.01875),
      box.y + box.height * (0.7 - 0.17 * Math.sin((i * Math.PI) / 16)),
    );
  const start = Date.now();
  await watch.mouse.up();
  const hasInk = () => {
    const c = document.querySelector(".stage12 canvas.ink");
    return (
      c &&
      c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height)
        .data.some((n, i) => i % 4 === 3 && n > 0)
    );
  };
  await publisher.waitForFunction(hasInk, null, { timeout: 12000 });
  console.log("publisher ink ms", Date.now() - start);
  const input = watch.locator(".chatwire .composer input:visible").first();
  const msg = "공유자 화면 테스트 · 여기 보세요!";
  await input.fill(msg);
  const sent = Date.now();
  await input.press("Enter");
  await publisher
    .locator(".liveFloat")
    .getByText(msg)
    .waitFor({ timeout: 12000 });
  console.log("publisher comment ms", Date.now() - sent);
  await publisher
    .locator(".stage12")
    .first()
    .screenshot({ path: "test-results/host-tab.png" });
  await pip.getByText(msg).waitFor({ timeout: 4500 });
  assert(
    await pip.locator("canvas").evaluate((c) =>
      c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height)
        .data.some((n, i) => i % 4 === 3 && n > 0),
    ),
  );
  await pip.screenshot({ path: "test-results/pip-tab.png", timeout: 4000 });
  assert.equal((await received("drawing.created")).streamId, sid);
  assert.equal((await received("message.created")).text, msg);
  console.log("PiP + native WS ink and chat OK");
  await publisher.getByText("그림 전체 지우기", { exact: true }).click();
  for (const p of pages)
    await p.waitForFunction("!(" + hasInk.toString() + ")()", null, {
      timeout: 9000,
    });
  assert.equal((await received("drawing.cleared")).streamId, sid);
  console.log("clear OK");

  const sender = new WebSocket("wss://plyt-iota.vercel.app/api/ws");
  sockets.push(sender);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(Error("mobile login timeout")),
      12000,
    );
    sender.on("open", () =>
      sender.send(JSON.stringify({ type: "session.auth", token: b })),
    );
    sender.on("error", reject);
    sender.on("message", (raw) => {
      const event = JSON.parse(raw);
      if (event.type === "session.ready") {
        for (const [topic, resourceId] of [
          ["conversation", room],
          ["live", active],
        ])
          sender.send(
            JSON.stringify({
              type: "subscription.add",
              payload: { topic, resourceId },
            }),
          );
      }
      if (event.type === "subscription.ready") {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
  const strokeId = crypto.randomUUID();
  sender.send(
    JSON.stringify({
      type: "drawing.stroke",
      payload: {
        liveId: active,
        streamId: sid,
        strokeId,
        color: "#52f4d0",
        width: 5,
        points: [
          { x: 0.32, y: 0.62 },
          { x: 0.47, y: 0.79 },
          { x: 0.7, y: 0.36 },
        ],
      },
    }),
  );
  const text = "모바일 연결 확인";
  await call(b, messages, "POST", {
    clientEventId: crypto.randomUUID(),
    liveId: active,
    text,
  });
  await publisher.waitForFunction(hasInk, null, { timeout: 12000 });
  await publisher
    .locator(".liveFloat")
    .getByText(text)
    .waitFor({ timeout: 10000 });
  assert(seen.some((e) => e.payload?.strokeId === strokeId));
  console.log("mobile sender WS stroke and message -> web host OK");
} finally {
  sockets.forEach((s) => s.close());
  await browser?.close();
  if (room)
    check(
      await db.rpc("plyt_extra", {
        task: "test_cleanup",
        p: { userId: users[0], roomId: room, run },
      }),
    );
  for (const id of users) {
    const storage = db.storage.from("plyt13-private");
    const folder = id + "/recordings";
    const list = check(await storage.list(folder));
    if (list.length)
      check(await storage.remove(list.map((x) => folder + "/" + x.name)));
    check(await db.auth.admin.deleteUser(id));
  }
  console.log("cleanup", users.length);
}

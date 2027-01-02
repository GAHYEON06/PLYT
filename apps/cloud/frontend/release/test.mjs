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
async function connect(token, publish, liveId, streamId) {
  const ws = new WebSocket("wss://plyt-iota.vercel.app/api/ws", { origin });
  sockets.push(ws);
  const next = () =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("WS TIMEOUT")), 18000);
      ws.once("message", (m) => {
        clearTimeout(timer);
        resolve(JSON.parse(m));
      });
      ws.once("error", reject);
    });
  ws.on("open", () =>
    ws.send(JSON.stringify({ type: "open", publish, token, liveId, streamId })),
  );
  const msg = await next();
  if (msg.kind !== "ready") throw Error("WS " + msg.error);
  return { next, send: (data) => ws.send(JSON.stringify(data)) };
}
try {
  browser = await chromium.launch({ channel: "chrome" });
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
    await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())),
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
  const live = await call(a, "rooms/" + room + "/lives", "POST", {
    title: "test",
  });
  const liveId = live.liveId,
    sid = live.streams[0].streamId;
  const host = await connect(a, true, liveId, sid),
    viewer = await connect(b, false, liveId, sid);
  const offered = host.next();
  viewer.send({ kind: "offer", sdp: "test" });
  const offer = await offered;
  assert.equal(offer.sdp, "test");
  const answered = viewer.next();
  host.send({ kind: "answer", id: offer.id, sdp: "back" });
  assert.equal((await answered).sdp, "back");
  console.log("WSS permissions + cross-instance signaling OK");
  await call(a, "lives/" + liveId + "/streams/" + sid, "DELETE");
  sockets.forEach((s) => s.close());
  const pages = [];
  for (const credentials of logins) {
    const tab = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    pages.push(tab);
    tab.setDefaultTimeout(24000);
    tab.on("response", r=>{ if(r.url().startsWith(origin+"/cloud/"))console.log("media",new URL(r.url()).pathname,r.status()) });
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
    await tab.addInitScript(() => {
      navigator.mediaDevices.getDisplayMedia = async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 480;
        canvas.height = 270;
        const ctx = canvas.getContext("2d");
        setInterval(() => {
          ctx.fillStyle = "#15161D";
          ctx.fillRect(0, 0, 480, 270);
          ctx.fillStyle = "#FCFE81";
          ctx.font = "bold 30px Arial";
          ctx.fillText("PLYT   " + Date.now(), 44, 145);
        }, 80);
        return canvas.captureStream(12);
      };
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
  await watch.getByRole("button",{name:/되감기 [1-9]/}).first().waitFor();
  await watch.locator(".liveChatTitle small").filter({hasText:"1명 시청 중"}).waitFor();
  await watch.screenshot({ path: "test-results/online-viewer.png" });
  await watch.getByText("클립 녹화", { exact: true }).first().click();
  await watch.waitForTimeout(1800);
  await watch.getByText("녹화 종료", { exact: true }).first().click();
  await watch.getByText("클립 다운로드", { exact: true }).waitFor();
  console.log("browser clip OK");
  await watch.getByText("비공개로 저장",{exact:true}).first().click()
  await watch.getByText("내 클립의 비공개 녹화에 저장했어요.",{exact:true}).waitFor()
  const files=(await call(b,"me/recordings")).items
  assert.equal(files.length,1)
  assert.equal((await call(a,"me/recordings")).items.length,0)
  const video=await fetch(files[0].playbackUrl)
  assert(video.ok)
  console.log("private clip isolation and playback",video.headers.get("content-type"),(await video.arrayBuffer()).byteLength)
  if(process.env.PLYT_PHONE==="1"){
   const {spawnSync}=await import("node:child_process")
   const adb=process.env.ADB
   const pkg="com.plyt.mobile.cloud.internet.qa"
   const active=(await call(a,"rooms/"+room)).liveId
   const put=spawnSync(adb,["shell","-T","run-as",pkg,"sh","-c","'mkdir -p files && cat > files/test.json'"],{input:JSON.stringify({...logins[1],room,live:active,uid:users[1]}),encoding:"utf8",timeout:12000})
   assert.equal(put.status,0,"temporary QA fixture")
   try{
     const result=spawnSync(adb,["shell","am","instrument","-w","-e","nonce","online",pkg+".test/com.plyt.mobile.CastTest"],{timeout:85000,encoding:"utf8"})
     console.log(result.stdout.slice(0,420))
     assert(result.stdout.includes("result=PASS"))
     assert((await call(a,messages)).items.some(item=>item.text==="from phone"))
   }finally{spawnSync(adb,["shell","run-as",pkg,"rm","-f","files/test.json"])}
  }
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
  for(const id of users) {
    const storage=db.storage.from("plyt13-private")
    const folder=id+"/recordings"
    const list=check(await storage.list(folder))
    if(list.length)check(await storage.remove(list.map(x=>folder+"/"+x.name)))
    check(await db.auth.admin.deleteUser(id))
  }
  console.log("cleanup", users.length);
}

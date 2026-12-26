import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
const url = process.env.VITE_SUPABASE_URL;
assert.equal(url, "https://tlztstoqrouyffmikjgq.supabase.co");
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const run = crypto.randomUUID().slice(0, 10),
  users = [],
  rooms = [];
let uiErrors = 0;
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const check = ({ error, data }) => {
  if (error) throw Error(error.code || error.message);
  return data;
};
let step = "init";
const log = (x) => {
  step = x;
  console.log(x);
};
const call = (page, ...args) =>
  page.evaluate((args) => window.api(...args), args);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function account(i) {
  const email = "plyt-test-" + run + i + "@example.com",
    password = crypto.randomUUID() + "Ab9!";
  const { user } = check(
    await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { plyt_name: "테스트" + run + i },
      app_metadata: { plyt_run: run },
    }),
  );
  users.push(user.id);
  const page = await browser.newPage();
  page.on("pageerror", (e) => {
    uiErrors++;
    console.log("UI ERROR", e.message.slice(0, 90));
  });
  await page.goto("http://127.0.0.1:5193/v1");
  await page.evaluate(async () => {
    const mod = await import("/src/v12.ts");
    window.api = mod.request;
    window.rtc = mod.rtc;
    window.listen = mod.realtime;
  });
  if (i === 1) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: "test-results/plyt-login.png" });
    const coffee = page.getByText("커피 후원하기", { exact: true }).first();
    await coffee.click({ timeout: 6000 });
    const sheet = page.locator("dialog.coffeePay");
    assert.equal(
      await sheet.locator("strong").innerText(),
      process.env.VITE_TOSS_ACCOUNT,
    );
    await sheet.screenshot({ path: "test-results/coffee.png" });
    await page
      .context()
      .grantPermissions(["clipboard-write", "clipboard-read"]);
    await sheet.getByRole("button", { name: "계좌번호 복사" }).click();
    await sheet.getByText("복사했어요").waitFor({ timeout: 3000 });
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      process.env.VITE_TOSS_ACCOUNT.replaceAll("-", ""),
    );
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    log("Bank account copy ok (no transfer)");
  }
  const auth = await call(page, 2, {}, { email, password });
  assert.equal(auth.me.needsProfile, true);
  await page.reload();
  await page.locator('input[name="name"]').fill("유저" + run.slice(0, 7) + i);
  await page.locator(".nickOk").waitFor({ timeout: 10000 });
  if (i === 1)
    await page.screenshot({ path: "test-results/plyt-onboarding.png" });
  await page.getByRole("button", { name: "시작하기", exact: true }).click();
  await page
    .locator('[aria-label="내 프로필"]')
    .first()
    .waitFor({ timeout: 12000 });
  assert.equal(
    (
      await page.evaluate(
        async () => await (await import("/src/v12.ts")).request(7),
      )
    ).user.userId,
    user.id,
  );
  await page.reload();
  await page.evaluate(async () => {
    const mod = await import("/src/v12.ts");
    window.api = mod.request;
    window.rtc = mod.rtc;
    window.listen = mod.realtime;
  });
  await call(page, 5);
  return page;
}
try {
  const a = await account(1),
    b = await account(2);
  log("two signed-in contexts; creating room");
  await call(a, 72, { userId: users[1] }, { following: true });
  await call(b, 72, { userId: users[0] }, { following: true });
  await a.reload();
  await a.evaluate(async () => {
    const mod = await import("/src/v12.ts");
    window.api = mod.request;
    window.rtc = mod.rtc;
  });
  await a
    .locator('[aria-label="그룹 대화방 만들기"]')
    .first()
    .click({ timeout: 15000 });
  const modal = a.locator("dialog.plytAsk");
  await modal.locator("input[name=title]").fill("PLYT test " + run);
  await modal.screenshot({ path: "test-results/plyt-room.png" });
  await modal.locator("button.plytAction").click();
  let room;
  for (let i = 0; i < 12 && !room; i++) {
    await delay(300);
    room = (await call(a, 10)).items.find(
      (x) => x.title === "PLYT test " + run,
    );
  }
  assert.ok(room);
  rooms.push(room.roomId);
  const R = { roomId: room.roomId },
    C = { conversationId: room.roomId };
  await a.locator(".channelMember").first().waitFor({ timeout: 15000 });
  await a.screenshot({
    path: "test-results/rail.png",
    clip: { x: 0, y: 0, width: 280, height: 680 },
  });
  await a.screenshot({
    path: "test-results/nav.png",
    clip: { x: 0, y: 0, width: 1440, height: 125 },
  });
  await a.locator(".topCoffee button").click({ timeout: 4000 });
  await a.locator("dialog.coffeePay").waitFor({ timeout: 3000 });
  await a.keyboard.press("Escape");
  await a.locator(".channelLink").first().click();
  await a.locator(".composer input:focus").waitFor({timeout:3000});
  await a.setViewportSize({ width: 390, height: 844 });
  await a.screenshot({ path: "test-results/mobileRoom.png" });
  await a.locator(".channelToggle").click({ timeout: 5000 });
  await a.locator(".channels").waitFor({ timeout: 3000 });
  await a.screenshot({ path: "test-results/drawer.png" });
  await a
    .locator(".channelShade")
    .click({ position: { x: 350, y: 340 }, timeout: 4000 });
  await a.locator(".channelCoffee button").click({ timeout: 4000 });
  await a.locator("dialog.coffeePay").waitFor({ timeout: 3000 });
  await a.keyboard.press("Escape");
  log("Desktop and phone sidebar, chat focus and coffee dialogs OK");
  await a.evaluate(async () => {
    const module = await import("/src/Dialog.tsx");
    void module.ask("방을 삭제할까요? 7일 동안 복구할 수 있어요.");
  });
  await a
    .locator("dialog[aria-labelledby=question]")
    .screenshot({ path: "test-results/plyt-dialog.png" });
  await a.keyboard.press("Escape");
  await a.setViewportSize({ width: 1440, height: 900 });
  await assert.rejects(call(b, 31, C), /FORBIDDEN/);
  const iv = await call(a, 24, R, { recipientId: users[1] });
  await call(b, 26, { invitationId: iv.id }, { decision: "accept" });
  await b.evaluate((c) => {
    window.received = [];
    window.sub = window.listen({ conversation: c }, (e) =>
      window.received.push(e.type),
    );
  }, room.roomId);
  await b.waitForFunction(() => received.includes("subscription.ready"), null, {
    timeout: 8000,
  });
  await call(a, 32, C, { text: "test", clientEventId: crypto.randomUUID() });
  assert.equal((await call(b, 31, C)).items[0].text, "test");
  await b.waitForFunction(() => received.includes("message.created"), null, {
    timeout: 9000,
  });
  await call(b, 33, C, { lastReadSeq: 1 });
  assert((await call(a, 31, C)).readers.some((m) => m.lastReadSeq === 1));
  log("invite, access control, message event and read receipt OK");
  const file = await a.evaluate(async (c) => {
    let form = new FormData();
    form.set("file", new File(["PLYT"], "sample.txt"));
    return api(32, c, form);
  }, C);
  assert.equal(
    (await call(b, 31, C, undefined, { fileId: file.fileId })).content,
    "UExZVA==",
  );
  log("file OK");
  const photo = await a.evaluate(async () => {
    const cv = document.createElement("canvas");
    const f = new FormData();
    f.set("file", await new Promise((r) => cv.toBlob(r)), "sample.png");
    f.set("usage", "win");
    return api(47, {}, f);
  });
  const effects = await call(
    a,
    88,
    { slot: "win" },
    { assetId: photo.assetId },
  );
  assert(await a.evaluate(async (u) => (await fetch(u)).ok, effects.winUrl));
  log("image and effects OK");
  const live = await call(a, 34, R, { title: "test" }),
    L = { liveId: live.liveId, streamId: live.streams[0].streamId };
  async function connect(page, publish, L) {
    await page.evaluate(
      async ([pub, L]) => {
        const video = document.body.appendChild(
          document.createElement("video"),
        );
        video.autoplay = true;
        video.muted = true;
        let source;
        if (pub) {
          const cv = document.createElement("canvas");
          cv.width = 320;
          cv.height = 180;
          const ctx = cv.getContext("2d");
          setInterval(() => {
            ctx.fillStyle = "hsl(" + (Date.now() % 360) + " 80% 50%)";
            ctx.fillRect(0, 0, 320, 180);
          }, 45);
          source = cv.captureStream(20);
        }
        window.stops ??= [];
        stops.push(
          await rtc(L.liveId, pub, video, source, () => {}, L.streamId, true),
        );
        if (!pub) window.remoteVideo = video;
      },
      [publish, L],
    );
  }
  await connect(a, true, L);
  for (let i = 0; i < 20; i++) {
    await delay(500);
    if ((await call(a, 35, L)).state === "live") break;
  }
  assert.equal((await call(a, 35, L)).state, "live");
  log("publisher live");
  await a.locator(".channelInfo .onAir").first().waitFor({ timeout: 14000 });
  await a.screenshot({
    path: "test-results/liveRail.png",
    clip: { x: 0, y: 0, width: 260, height: 748 },
  });
  await connect(b, false, L);
  await b.waitForFunction(
    () => remoteVideo.videoWidth === 320 && remoteVideo.currentTime > 0,
    null,
    { timeout: 15000 },
  );
  log("WebRTC decoded frames");
  await call(a, 51, L, { enabled: true });
  await b.evaluate(
    (L) =>
      sub.send("drawing.stroke", {
        ...L,
        strokeId: crypto.randomUUID(),
        points: [{ x: 0.3, y: 0.5 }],
        color: "#ab1234",
        width: 3,
      }),
    L,
  );
  await b.waitForFunction(() => received.includes("drawing.created"), null, {
    timeout: 9000,
  });
  let m = await call(b, 43, L, { text: "mission" });
  await assert.rejects(
    call(b, 44, m, { decision: "accept", version: m.version }),
    /FORBIDDEN/,
  );
  m = await call(a, 44, m, { decision: "accept", version: m.version });
  assert.equal(
    (await call(a, 45, m, { result: "success", version: m.version })).state,
    "success",
  );
  await call(b, 46, L, { message: "cheer" });
  log("drawing, mission and cheer OK");
  const second = await call(b, 86, { liveId: L.liveId }, { title: "second" });
  await connect(b, true, second);
  await delay(1800);
  assert.equal(
    (await call(b, 35, L)).streams.filter((x) => x.state === "live").length,
    2,
  );
  await call(b, 87, second);
  assert.equal((await call(a, 35, L)).streams.length, 1);
  log("multi-stream OK");
  let edit;
  for (let i = 0; i < 18; i++) {
    try {
      edit = await call(a, 53, L);
      break;
    } catch (e) {
      if (!e.message.includes("WARMUP")) throw e;
      await delay(1500);
    }
  }
  assert(edit?.anchorMs > 1000);
  const replay = await call(b, 52, L);
  assert(
    await b.evaluate(async (u) => {
      const text = await (await fetch(u)).text();
      const name = text.split("\n").find((x) => x.endsWith(".ts"));
      return (
        (
          await (
            await fetch(new URL(name, new URL(u, location.href)))
          ).arrayBuffer()
        ).byteLength > 100
      );
    }, replay.playlistUrl),
  );
  log("replay and edit OK");
  let job = await call(a, 55, edit, {
    title: "test",
    startMs: edit.earliestMs,
    endMs: edit.earliestMs + 1000,
  });
  for (
    let i = 0;
    i < 25 && job.status !== "ready" && job.status !== "failed";
    i++
  ) {
    await delay(800);
    job = await call(a, 56, job);
  }
  assert.equal(job.status, "ready");
  const play = await call(a, 67, job);
  await a.evaluate(async (u) => {
    const v = document.createElement("video");
    v.src = u;
    v.muted = true;
    await Promise.race([
      v.play(),
      new Promise((_, reject) =>
        setTimeout(() => reject(Error("PLAY_TIMEOUT")), 12000),
      ),
    ]);
    v.pause();
  }, play.playbackUrl);
  await assert.rejects(call(b, 67, job), /NOT_FOUND/);
  await call(a, 60, job);
  await call(a, 87, L);
  assert.equal(uiErrors, 0);
  log("MP4 playback, access control and end OK");
  log("retirement");
  await assert.rejects(
    call(b, 90, {}, { confirmUserId: users[0] }),
    /RELOGIN_REQUIRED/,
  );
  const info = check(await db.auth.admin.getUserById(users[1])).user;
  assert.equal(info.app_metadata.plyt_run, run);
  assert.equal((await call(b, 90, {}, { confirmUserId: users[1] })).done, true);
  const retired = check(await db.auth.admin.getUserById(users[1])).user;
  assert.ok(Date.parse(retired.banned_until) > Date.now());
  await assert.rejects(call(b, 5));
  log("Retired test account, auth ban and session removal OK");
} catch (e) {
  console.log("FAILED", step, e.message.slice(0, 300));
  process.exitCode = 1;
} finally {
  await browser.close();
  for (const roomId of rooms) {
    const { error } = await db.rpc("plyt_extra", {
      task: "test_cleanup",
      p: { roomId, userId: users[0], run },
    });
    if (error) {
      console.log("cleanup error", error.code, run, roomId);
      process.exitCode = 1;
    }
  }
  for (const id of users) {
    const files = check(await db.storage.from("plyt13-private").list(id));
    if (files.length)
      check(
        await db.storage
          .from("plyt13-private")
          .remove(files.map((f) => id + "/" + f.name)),
      );
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) {
      console.log("cleanup account failed", error.code, run);
      process.exitCode = 1;
    }
  }
  console.log("cleanup finished", users.length);
}

// Dedicated Chrome profile. Only the uniquely titled test tab is selected for sharing.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
const run = crypto.randomUUID().slice(0, 9);
const title = "PLYT-LIVE-" + run;
const start = "http://127.0.0.1:5193/v1";
const project = process.env.VITE_SUPABASE_URL;
assert.equal(project, "https://tlztstoqrouyffmikjgq.supabase.co");
const db = createClient(project, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
function check({ error, data }) {
  if (error) throw Error(error.code);
  return data;
}
const users = [];
const browser = await chromium.launch({
  channel: "chrome",
  headless: false,
  args: [
    "--window-size=1200,850",
    "--auto-select-desktop-capture-source=" + title,
    "--auto-select-tab-capture-source-by-title=" + title,
    "--enable-usermedia-screen-capturing",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const call = (page, ...args) =>
  page.evaluate(async (a) => (await import("/src/v12.ts")).request(...a), args);
let a, b, room, live;
const uiErrors = [];
async function signIn(i) {
  const email = "plyt-test-" + run + i + "@example.com",
    password = crypto.randomUUID() + "Zz9!";
  const user = check(
    await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { plyt_run: run },
    }),
  ).user;
  users.push(user.id);
  const p = await (
    await browser.newContext({ viewport: { width: 1280, height: 800 } })
  ).newPage();
  p.setDefaultTimeout(18000);
  p.on("pageerror", (e) => uiErrors.push(e.message.slice(0, 80)));
  await p.goto(start);
  await call(p, 2, {}, { email, password });
  await call(
    p,
    80,
    {},
    { name: "플리트" + run.slice(0, 5) + i, bio: "PLYT 테스트 계정 B" },
  );
  return p;
}
const screen = async (p, name) =>
  p.screenshot({ path: "test-results/" + name + ".png" });
try {
  a = await signIn(1);
  b = await signIn(2);
  const demo = await a.context().newPage();
  await demo.setContent(
    "<title>" +
      title +
      '</title><style>body{background:#202330;color:#ffff68;display:grid;place-items:center;height:100vh;margin:0;font:700 68px Arial}</style><div>PLYT LIVE <span></span></div><script>let i=0;setInterval(()=>document.querySelector("span").textContent=++i,80)</script>',
  );
  const showTarget = async () => {
    await demo.bringToFront();
    await demo.waitForTimeout(220);
    execFileSync("powershell.exe", ["-NoProfile", "-Command",
      `$qa=Get-Process chrome | Where-Object { $_.MainWindowTitle -like '${title}*' } | Select-Object -First 1; if (!$qa) {throw 'QA tab not found'}; (New-Object -ComObject WScript.Shell).AppActivate($qa.Id)`
    ], {windowsHide:true});
  };
  room = (await call(a, 14, {}, { title: "PLYT test " + run })).room;
  const invitation = await call(a, 23, room);
  await call(b, 25, {}, { token: invitation.token });
  await a.bringToFront();
  await a.setViewportSize({ width: 390, height: 650 });
  await a.reload();
  await a.locator(".phoneNav [aria-label='내 프로필']").click();
  await a.locator(".profileLogout").waitFor();
  await screen(a, "me");
  await a.getByRole("button", { name: "프로필 수정", exact: true }).click();
  const edit = a.locator("dialog.editPlyt");
  await edit.waitFor();
  await screen(a, "edited-mobile");
  for (const width of [320, 390, 1280]) {
    await a.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    const layout = await edit.evaluate((el) => {
      const box = (s) => el.querySelector(s).getBoundingClientRect();
      return (
        el.scrollWidth <= el.clientWidth + 1 &&
        box(".nickField input").bottom < box("textarea").top &&
        box("textarea").bottom < box(".profileSave").top &&
        Math.abs(
          box(".portraitEdit i").left +
            box(".portraitEdit i").width / 2 -
            innerWidth / 2,
        ) < 4
      );
    });
    assert(layout, "Profile layout at " + width);
  }
  await screen(a, "edited-desktop");
  await edit.locator("textarea").fill("플리트와 함께 게임 중");
  await edit.getByRole("button", { name: "저장", exact: true }).click();
  await edit.waitFor({ state: "hidden" });
  assert.equal((await call(a, 7)).bio, "플리트와 함께 게임 중");
  await a.reload();
  console.log("PASS profile responsive layout, bio save, logout visible");
  await a.locator(".channelRail button[title^='PLYT test']").click();
  await a
    .locator(".roomheadwire")
    .getByText("라이브 시작하기", { exact: true })
    .click();
  const sheet = a.locator('[aria-label="송출할 화면 선택"]');
  for (const name of ["전체 화면", "게임 창", "브라우저 탭"]) {
    const choice = sheet.getByRole("button", { name, exact: true });
    await choice.click();
    await sheet
      .locator(".captureOptions [aria-pressed=true]")
      .filter({ hasText: name })
      .waitFor({ timeout: 3000 });
    assert.equal(
      await sheet.locator(".captureOptions [aria-pressed=true]").count(),
      1,
    );
  }
  await sheet.getByRole("checkbox", { name: "게임 소리" }).uncheck();
  await sheet.screenshot({ path: "test-results/targets.png" });
  console.log("PASS three source buttons");
  await sheet.getByText("브라우저 탭 송출하기", { exact: true }).click();
  await a.waitForFunction(
    () =>
      document.querySelector(".captureFail") ||
      document.querySelector(".stage12 video")?.srcObject,
    null,
    { timeout: 25000 },
  );
  if (await a.locator(".captureFail").count())
    throw Error(await a.locator(".captureFail").innerText());
  await a.waitForFunction(
    () =>
      document
        .querySelector(".stage12 video")
        ?.srcObject?.getVideoTracks()[0]
        ?.getSettings().displaySurface === "browser",
    null,
    { timeout: 30000 },
  );
  await a.waitForFunction(
    () => document.querySelector(".liveOverlayControl .pinLive:not(:disabled)"),
    null,
    { timeout: 24000 },
  );
  live = await call(a, 35, { liveId: (await call(a, 15, room)).liveId });
  const L = { liveId: live.liveId, streamId: live.streams[0].streamId };
  assert.equal(live.state, "live");
  for (let i = 0; i < 12 && !live.streams[0].drawingEnabled; i++) {
    await a.waitForTimeout(250);
    live = await call(a, 35, L);
  }
  assert(live.streams[0].drawingEnabled);
  console.log("PASS real Chrome tab via getDisplayMedia and PLYT broadcast UI");
  await b.reload();
  await b.bringToFront();
  await b.locator(".channelRail button[title^='PLYT test']").click();
  await b.getByRole("button", { name: "시청하기", exact: true }).click();
  await b.waitForFunction(() => {
    const v = document.querySelector(".stage12 video");
    return v.videoWidth > 0 && v.currentTime > 0.4;
  });
  await screen(b, "live-viewer");
  console.log("PASS decoded on viewer");
  const denied = await b.evaluate(async (L) => {
    try {
      await (
        await import("/src/supabase.ts")
      ).cloudRequest(
        107,
        {},
        { ...L, mode: "screen", ratio: 16 / 9 },
        {},
        undefined,
      );
      return false;
    } catch (e) {
      return e.message === "NOT_PUBLISHER";
    }
  }, L);
  assert(denied);
  await a.bringToFront();
  await a.locator(".liveOverlayControl .pinLive").click();
  await showTarget();
  const status = async () =>
    a.evaluate(
      async (L) =>
        (await import("/src/supabase.ts")).cloudRequest(
          107,
          {},
          { ...L, mode: "status" },
          {},
          undefined,
        ),
      L,
    );
  let state;
  for (let i = 0; i < 20; i++) {
    await a.waitForTimeout(600);
    state = await status();
    if (state.visible && state.aligned) break;
  }
  console.log("Before viewer input", state);
  assert.ok(state.visible && state.aligned, "target not visible");
  await a.waitForTimeout(300);
  await b.bringToFront();
  await b.getByRole("button", { name: "그리기", exact: true }).click();
  const ink = b.locator(".stage12 canvas.ink");
  const rect = await ink.boundingBox();
  await b.mouse.move(rect.x + rect.width * 0.25, rect.y + rect.height * 0.35);
  await b.mouse.down();
  await b.mouse.move(rect.x + rect.width * 0.75, rect.y + rect.height * 0.65, {
    steps: 12,
  });
  await b.mouse.up();
  await Promise.all([
    call(b, 32, room, {
      liveId: L.liveId,
      text: "진짜 라이브 테스트",
      clientEventId: crypto.randomUUID(),
    }),
    call(b, 46, L, { message: "응원해요!" }),
  ]);
  await showTarget();
  for (let i = 0; i < 16; i++) {
    await a.waitForTimeout(300);
    state = await status();
    if (state.visible && state.strokes >= 1 && state.cards >= 2) break;
  }
  console.log("Pinned game overlay", state);
  assert.ok(
    state.visible && state.aligned && state.strokes >= 1 && state.cards >= 2,
  );
  await a.bringToFront();
  await a.waitForTimeout(450);
  assert.equal(
    (await status()).visible,
    false,
    "overlay must hide outside target",
  );
  assert.equal(await a.locator(".stage12 canvas.ink").count(), 0);
  await screen(a, "live-cast");
  await showTarget();
  await a.waitForTimeout(400);
  assert.ok((await status()).strokes >= 1);
  await call(a, 51, L, { enabled: false });
  for (let i = 0; i < 15; i++) {
    await a.waitForTimeout(300);
    state = await status();
    if (!state.strokes) break;
  }
  assert.equal(state.strokes, 0);
  console.log(
    "PASS stroke drawn on actual shared window, hidden on PLYT, cleared on disabled drawing",
  );
  await a.bringToFront();
  await a.locator(".liveOverlayControl .pinLive").click();
  await a.getByRole("button", { name: "플로팅 켜기", exact: true }).waitFor();
  await a.evaluate(() =>
    document
      .querySelector(".stage12 video")
      .srcObject.getVideoTracks()[0]
      .dispatchEvent(new Event("ended")),
  );
  await a.waitForFunction(() => !document.querySelector(".liveOverlayControl"));
  await a.locator(".topLogout").click();
  await a.locator(".plytAsk .plytAction").click();
  await a.locator(".authwire input[name=email]").waitFor();
  await assert.rejects(call(a, 5));
  assert.deepEqual(uiErrors, []);
  console.log("PASS drawing cleared, capture stopped, web logout");
} catch (e) {
  if (a) await screen(a, "failed-live").catch(() => {});
  console.log(
    "FAIL",
    e.message.slice(0, 250),
    e.stack?.split("live-ui.mjs:").at(-1).slice(0, 35),
    uiErrors,
  );
  process.exitCode = 1;
} finally {
  await browser.close();
  if (room)
    check(
      await db.rpc("plyt_extra", {
        task: "test_cleanup",
        p: { roomId: room.roomId, userId: users[0], run },
      }),
    );
  for (const id of users) check(await db.auth.admin.deleteUser(id));
  console.log("cleanup", users.length);
}

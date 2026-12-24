import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const adb = process.env.ADB || "adb",
  exec = promisify(execFile);
const run = crypto.randomUUID().slice(0, 9),
  u = [],
  project = process.env.VITE_SUPABASE_URL;
assert.equal(project, "https://tlztstoqrouyffmikjgq.supabase.co");
const admin = createClient(project, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const checked = ({ error, data }) => {
  if (error) throw Error(error.code);
  return data;
};
const browser = await chromium.launch({ channel: "chrome" });
let room, server;
try {
  for (let i = 0; i < 2; i++) {
    const email = "plyt-test-" + run + i + "@example.com",
      password = crypto.randomUUID() + "Zz5!";
    const { user } = checked(
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { plyt_name: "테스트" + run + i },
        app_metadata: { plyt_run: run },
      }),
    );
    u.push({ userId: user.id, email, password });
  }
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5193/v1");
  const call = (...args) =>
    page.evaluate(
      async (args) => (await import("/src/v12.ts")).request(...args),
      args,
    );
  await call(2, {}, u[0]);
  await call(80, {}, { name: "웹" + run });
  room = (await call(14, {}, { title: "PLYT test " + run })).room.roomId;
  const link = await call(23, { roomId: room });
  const invite = link.token;
  await call(
    32,
    { conversationId: room },
    { text: "from web", clientEventId: crypto.randomUUID() },
  );
  const live = await call(34, { roomId: room }, { title: "Phone test" });
  const liveId = live.liveId;
  await page.evaluate(async (l) => {
    const cv = document.createElement("canvas");
    cv.width = 320;
    cv.height = 180;
    const ctx = cv.getContext("2d");
    setInterval(() => {
      ctx.fillStyle = "hsl(" + (Date.now() % 360) + " 70% 50%)";
      ctx.fillRect(0, 0, 320, 180);
    }, 50);
    const { rtc } = await import("/src/v12.ts");
    window.stopCast = await rtc(
      l.liveId,
      true,
      document.createElement("video"),
      cv.captureStream(20),
      () => {},
      l.streams[0].streamId,
    );
  }, live);
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 400));
    if ((await call(35, { liveId })).state === "live") break;
  }
  const nonce = crypto.randomUUID();
  let used = false,
    sent = false;
  await call(
    51,
    { liveId },
    { streamId: live.streams[0].streamId, enabled: true },
  );
  const since = await page.evaluate(
    async (roomId) =>
      (
        await (
          await import("/src/supabase.ts")
        ).cloudRequest(106, {}, { roomId }, {}, undefined)
      ).after,
    room,
  );
  const L = { liveId, streamId: live.streams[0].streamId };
  server = createServer(async (req, res) => {
    if (used && !sent && req.url === "/" + nonce + "/events") {
      sent = true;
      try {
        await call(
          32,
          { conversationId: room },
          { liveId, text: "실시간 댓글", clientEventId: crypto.randomUUID() },
        );
        res.end("ok");
      } catch (e) {
        console.log("event error", e.message.slice(0, 90));
        res.end("failed");
      }
      return;
    }
    if (used || req.url !== "/" + nonce) {
      res.writeHead(404);
      res.end();
      return;
    }
    used = true;
    res.setHeader("Cache-Control", "no-store");
    res.end(
      JSON.stringify({
        ...u[1],
        room,
        liveId,
        invite,
        name: "모바일" + run.slice(0, 7),
      }),
    );
  });
  await new Promise((r) => server.listen(18415, "127.0.0.1", r));
  await exec(adb, ["reverse", "tcp:18415", "tcp:18415"]);
  const { stdout } = await exec(
    adb,
    [
      "shell",
      "am",
      "instrument",
      "-w",
      "-e",
      "nonce",
      nonce,
      "com.plyt.mobile.cloud.qa.test/com.plyt.mobile.CastTest",
    ],
    { timeout: 100000 },
  );
  console.log(stdout.slice(0, 350));
  assert.ok(stdout.includes("result=PASS"));
  const history = await call(31, { conversationId: room });
  assert(
    history.items.some(
      (m) => m.text === "from android" && m.author.userId === u[1].userId,
    ),
  );
  const fromPhone = await page.evaluate(
    async ({ roomId, after }) =>
      (
        await (
          await import("/src/supabase.ts")
        ).cloudRequest(100, {}, { roomId, after, limit: 50 }, {}, undefined)
      ).items,
    { roomId: room, after: since },
  );
  assert.ok(
    fromPhone.some(
      (e) =>
        e.kind === "drawing.created" &&
        e.data.actor === u[1].userId &&
        e.data.points.length === 256,
    ),
  );
  console.log("PASS Android long stroke -> Supabase");
  console.log("PASS Chrome -> Supabase -> Android -> Supabase -> Chrome");
} finally {
  server?.close();
  if (server)
    await exec(adb, ["reverse", "--remove", "tcp:18415"]).catch(() => {});
  await browser.close();
  if (room)
    checked(
      await admin.rpc("plyt_extra", {
        task: "test_cleanup",
        p: { roomId: room, userId: u[0].userId, run },
      }),
    );
  for (const x of u) checked(await admin.auth.admin.deleteUser(x.userId));
  console.log("cleanup", u.length);
}

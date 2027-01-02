import { test, expect } from "@playwright/test";
test("독립 WebRTC 송출 3개, 재연결 및 개별 종료", async ({ page }) => {
  test.setTimeout(process.env.PLYT_SOAK ? 360000 : 65000);
  await page.route("**/multi-test", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await page.route("**/src/supabase.ts*", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: 'export const liveToken=async()=>"test",cloudRequest=async()=>({iceServers:[]})',
    }),
  );
  const hosts = new Map(),
    viewers = new Map();
  await page.routeWebSocket("**/api/ws", (ws) => {
    let key = "",
      publish = false;
    ws.onMessage((packet) => {
      const msg = JSON.parse(String(packet));
      if (msg.type === "open") {
        key = msg.streamId;
        publish = msg.publish;
        (publish ? hosts : viewers).set(key, ws);
        ws.send(JSON.stringify({ kind: "ready", id: key }));
        return;
      }
      (publish ? viewers : hosts)
        .get(key)
        ?.send(JSON.stringify({ ...msg, id: key }));
    });
  });
  await page.goto("/multi-test");
  await page.evaluate(async () => {
    const path = "/src/direct.ts";
    const { direct } = await import(/* @vite-ignore */ path);
    const w = window as any;
    w.stops = [];
    w.lost = 0;
    const video = () =>
      document.body.appendChild(document.createElement("video"));
    for (let i = 0; i < 3; i++) {
      const c = document.createElement("canvas");
      c.width = 320 + i * 40;
      c.height = 180;
      const ctx = c.getContext("2d")!;
      setInterval(() => {
        ctx.fillStyle = ["red", "blue", "green"][i];
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "black";
        ctx.fillRect((Date.now() / 10) % 300, 0, 10, 60);
      }, 50);
      const publisher = video(),
        watch = video();
      watch.id = "watch" + i;
      const id = "stream" + i;
      const stop = await direct(
        "room",
        true,
        publisher,
        c.captureStream(15),
        () => w.lost++,
        id,
      );
      const end = await direct(
        "room",
        false,
        watch,
        undefined,
        () => w.lost++,
        id,
        true,
      );
      w.stops.push(() => {
        end();
        stop();
      });
    }
  });
  const widths = () =>
    page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLVideoElement>("[id^=watch]"),
        (v) => v.videoWidth,
      ),
    );
  await expect.poll(widths, { timeout: 22000 }).toEqual([320, 360, 400]);
  if (process.env.PLYT_SOAK) {
    const frames = () => page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLVideoElement>("[id^=watch]"),
        v => v.getVideoPlaybackQuality().totalVideoFrames));
    let previous=await frames();
    for(let round=0;round<9;round++){
      await page.waitForTimeout(30000);
      const current=await frames();
      expect(current.every((n,i)=>n>previous[i])).toBe(true);
      previous=current;
    }
  }
  const old = viewers.get("stream1");
  await old.close({ code: 1012 });
  await expect
    .poll(() => old !== viewers.get("stream1"), { timeout: 11000 })
    .toBe(true);
  await expect.poll(widths, { timeout: 16000 }).toEqual([320, 360, 400]);
  await page.evaluate(() => (window as any).stops[1]());
  await expect.poll(widths).toEqual([320, 0, 400]);
  expect(
    await page.evaluate(() => {
      const w = window as any;
      w.stops[0]();
      w.stops[2]();
      return w.lost;
    }),
  ).toBe(0);
});

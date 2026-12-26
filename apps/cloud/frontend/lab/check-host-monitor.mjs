import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({
  configFile: false,
  plugins: [
    {
      name: "fixture",
      resolveId(id) {
        if (id === "/fixture.js") return id;
      },
      load(id) {
        if (id === "/fixture.js")
          return "export {createElement as h} from 'react'; export {createRoot} from 'react-dom/client';";
      },
    },
  ],
  server: { host: "127.0.0.1", port: 5287 },
  optimizeDeps: { include: ["react", "react-dom/client", "react/jsx-runtime"] },
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const [host, viewer] = await Promise.all(
    [1280, 390].map(async (width) => {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      page.on("pageerror", (e) => console.error(e.message));
      await page.route("**/fixture.html", (r) =>
        r.fulfill({
          contentType: "text/html",
          body: '<div class="v12 wire"><div class="streamwire"><div class="stage12"><video muted autoplay></video><div id="app"></div><div class="liveFloat"></div></div></div></div>',
        }),
      );
      await page.goto(server.resolvedUrls.local[0] + "fixture.html");
      await page.evaluate(async (host) => {
        const { h, createRoot } = await import("/fixture.js");
        const { Drawing } = await import("/src/Drawing.tsx"),
          { HostMonitor } = await import("/src/HostMonitor.tsx");
        for (const file of ["style", "workspace", "wire", "live-ui"])
          await import("/src/" + file + ".css");
        const video = document.querySelector("video"),
          canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 360;
        const stream = canvas.captureStream(10);
        video.srcObject = stream;
        canvas.getContext("2d").fillRect(0, 0, 640, 360);
        window.events = [];
        createRoot(document.querySelector("#app")).render(
          h(
            "div",
            {},
            h(Drawing, {
              network: true,
              readOnly: host,
              locked: host,
              video,
              emit: (e) => events.push(e),
              listen: (f) => {
                window.receive = f;
                return () => {};
              },
            }),
            host ? h(HostMonitor, { video, stream }) : null,
          ),
        );
      }, width === 1280);
      await page.waitForFunction(() => window.receive !== undefined, null, {
        timeout: 4000,
      });
      return page;
    }),
  );
  assert.equal(await host.locator(".tools").count(), 0);
  const box = await viewer.locator(".ink").boundingBox();
  await viewer.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
  await viewer.mouse.down();
  await viewer.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5, {
    steps: 10,
  });
  await viewer.mouse.up();
  const stroke = await viewer.evaluate(() => events[0]);
  assert.ok(stroke.stroke.points.length > 1);
  await host.evaluate((e) => receive(e), stroke);
  const pixel = (p) =>
    p
      .locator("canvas")
      .evaluate(
        (c) =>
          c.getContext("2d").getImageData(c.width / 2, c.height / 2, 1, 1)
            .data[3],
      );
  assert.ok(await pixel(host));
  console.log("mobile stroke -> host canvas OK");
  const popup = host.context().waitForEvent("page", { timeout: 5000 });
  await host.getByText("작은 창으로 보기").click({ timeout: 4000 });
  const pip = await popup;
  await host.evaluate(() => {
    const item = document.createElement("div");
    item.textContent = "실시간 댓글";
    document.querySelector(".liveFloat").append(item);
  });
  await pip.getByText("실시간 댓글").waitFor({ timeout: 3000 });
  assert.ok(await pixel(pip));
  await host.evaluate(() => {
    receive({ clear: true });
    document.querySelector(".liveFloat").replaceChildren();
  });
  await pip
    .getByText("실시간 댓글")
    .waitFor({ state: "detached", timeout: 3000 });
  assert.equal(await pixel(pip), 0);
  assert.equal(await pixel(host), 0);
  await host.getByText("작은 창 닫기").click();
  await host.evaluate(() =>
    document.querySelector(".stage12").requestFullscreen(),
  );
  await host.waitForFunction(
    () =>
      document.fullscreenElement &&
      document.querySelector(".ink").clientHeight === innerHeight,
    null,
    { timeout: 3000 },
  );
  await host.evaluate((e) => receive(e), stroke);
  assert.ok(await pixel(host));
  console.log("PiP ink, chat, clear and full-screen ink OK");
} finally {
  await browser?.close();
  await server.close();
}

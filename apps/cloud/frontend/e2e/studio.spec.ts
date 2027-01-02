import { test, expect } from "@playwright/test";
test("실시간 영상에서 구간 선택, 재생, 클립 다운로드", async ({
  page,
}, info) => {
  test.setTimeout(process.env.PLYT_SOAK ? 210000 : 55000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/studio-test", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<div id="root"></div><video muted autoplay id="live"></video>',
    }),
  );
  await page.goto("/studio-test");
  await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext("2d")!;
    setInterval(() => {
      ctx.fillStyle = "#252940";
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = "#ffff68";
      ctx.fillRect((Date.now() / 10) % 580, 150, 60, 60);
    }, 33);
    const video = document.querySelector("video")!;
    video.srcObject = canvas.captureStream(30);
    await video.play();
    (await load("/e2e/mountStudio.tsx")).mount(video);
  });
  if (process.env.PLYT_SOAK) {
    await expect(page.getByText("되감기 120초")).toBeVisible({
      timeout: 150000,
    });
    await page.waitForTimeout(12000);
    await page.getByText("되감기 120초").click();
    const seek = page.getByRole("slider", { name: "재생 위치" });
    expect(Number(await seek.getAttribute("min"))).toBeGreaterThan(6);
    await seek.press("Home");
    await page.getByText("실시간으로 돌아가기").click();
    await page.getByText("되감기 120초").click();
  } else
    await page
      .getByRole("button", { name: /되감기 [4-9]초/ })
      .click({ timeout: 20000 });
  await expect(page.locator(".plytPreview aside video")).toBeVisible();
  await page.getByText("클립 생성").click();
  await page.getByPlaceholder("클립 제목").fill("결정적인 순간");
  await page.getByRole("slider", { name: /시작/ }).press("ArrowRight");
  await page.getByText("구간 미리보기").click();
  await page.screenshot({ path: info.outputPath("editor.png") });
  await page.getByText(/생성하기/).click();
  const link = page.getByText("다운로드", { exact: true });
  await expect(link).toBeVisible({ timeout: 26000 });
  const check = await link.evaluate(async (a) => {
    const file = await (await fetch((a as HTMLAnchorElement).href)).blob();
    const v = document.createElement("video");
    v.muted = true;
    v.src = URL.createObjectURL(file);
    await v.play();
    return [file.size, v.videoWidth];
  });
  expect(check[0]).toBeGreaterThan(1000);
  expect(check[1]).toBe(640);
  await page.setViewportSize({ width: 390, height: 844 });
  const modal = page.getByRole("dialog");
  expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.getByLabel("닫기").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

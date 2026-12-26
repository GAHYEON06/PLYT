import { test, expect } from "@playwright/test";
test("서버 계정·세션 복구·미로그인 초대 및 로그아웃", async ({
  page,
  browser,
}) => {
  test.skip(!process.env.TEST_ROOM_KEY && !process.env.PLYT_WIN_TEST);
  await page.goto("/");
  await expect(page.getByText("HTTP · 연결됨")).toBeVisible();
  await page.getByText("회원가입", { exact: true }).click();
  await page.getByPlaceholder("이름", { exact: true }).fill("가현테스트");
  const email = Date.now() + "@example.test";
  const pw = crypto.randomUUID();
  await page.getByPlaceholder("이메일").fill(email);
  await page.getByPlaceholder("비밀번호").fill(pw);
  await page.getByText("가입하기").click();
  await expect(page.getByText("가현테스트")).toBeVisible();
  await page.reload();
  await expect(page.getByText("가현테스트")).toBeVisible();
  await page.getByText("로그아웃").click();
  await page.getByPlaceholder("이메일").fill(email);
  await page.getByPlaceholder("비밀번호").fill(pw);
  await page.getByText("로그인", { exact: true }).click();
  await expect(page.getByText("가현테스트")).toBeVisible();
  const q = await browser.newPage();
  await q.goto("/");
  await page.getByText("방 만들기").click();
  await expect(page.getByText("보내기", { exact: true })).toBeVisible();
  await q.goto(page.url());
  await expect(q.getByText("보내기", { exact: true })).toHaveCount(0);
  await page.getByText("로그아웃").click();
  await expect(page.getByText("보내기", { exact: true })).toHaveCount(0);
  expect((await q.request.get("/rtc/status")).status()).toBe(401);
  expect((await q.request.get("/replay/")).status()).toBe(401);
  await q.close();
});

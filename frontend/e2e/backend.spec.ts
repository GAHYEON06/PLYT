import { test, expect } from "@playwright/test";
test("실제 C++ 계정·세션 복구·Redis 방 인증·메시지 전달", async ({
  page,
  browser,
}) => {
  test.skip(!process.env.TEST_ROOM_KEY);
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
  await q.getByPlaceholder("개발용 방 토큰").fill("not-authorized-example");
  await q.getByText("서버 방 입장").click();
  await expect(q.getByText("방 이름이나 토큰을 확인하세요.")).toBeVisible();
  for (const p of [page, q]) {
    await p.getByPlaceholder("개발용 방 토큰").fill(process.env.TEST_ROOM_KEY!);
    await p.getByText("서버 방 입장").click();
    await expect(p.getByText("demo 입장 완료")).toBeVisible();
  }
  await page.getByPlaceholder("서버 채팅").fill("실제 서버 메시지");
  await page.getByText("서버 전송").click();
  await expect(q.getByText(/실제 서버 메시지/)).toBeVisible();
  for (const p of [page, q]) {
    await p.getByText("서버 방 나가기").click();
    await p.getByText("로컬 서버 방 바로 입장").click();
    await expect(p.getByText("demo 입장 완료")).toBeVisible({ timeout: 13000 });
  }
  await q.getByPlaceholder("서버 채팅").fill("로컬 방 전달");
  await q.getByText("서버 전송").click();
  await expect(page.getByText(/로컬 방 전달/)).toBeVisible();
  await q.close();
});

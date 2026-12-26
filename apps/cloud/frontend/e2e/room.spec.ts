import { test, expect, type Page } from "@playwright/test";
async function login(p: Page, name: string, url = "/") {
  await p.goto(url);
  await p.getByText("회원가입", { exact: true }).click();
  await p.getByPlaceholder("이름", { exact: true }).fill(name);
  await p
    .getByPlaceholder("이메일")
    .fill(crypto.randomUUID() + "@example.test");
  await p.getByPlaceholder("비밀번호").fill(crypto.randomUUID());
  await p.getByText("가입하기").click();
  await expect(
    p
      .locator("strong")
      .getByText(name)
      .or(p.locator("strong").filter({ hasText: name }))
      .first(),
  ).toBeVisible();
}
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function draw(p: Page) {
  await p.locator("canvas").scrollIntoViewIfNeeded();
  const b = (await p.locator("canvas").boundingBox())!;
  await p.mouse.move(b.x + 80, b.y + 70);
  await p.mouse.down();
  await p.mouse.move(b.x + 150, b.y + 70, { steps: 10 });
  await p.mouse.up();
}
const painted = (p: Page) =>
  p
    .locator("canvas")
    .evaluate(
      (c: HTMLCanvasElement) =>
        c.getContext("2d")!.getImageData(80, 70, 1, 1).data[3] > 0,
    );
async function fake(p: Page, audio = false) {
  await p.evaluate((audio) => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 360;
      const ctx = c.getContext("2d")!;
      setInterval(() => {
        ctx.fillStyle = "teal";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "white";
        ctx.fillText(String(Date.now()), 30, 40);
      }, 40);
      const stream = c.captureStream(25);
      if (audio) {
        const ctx = new AudioContext(),
          osc = ctx.createOscillator(),
          dest = ctx.createMediaStreamDestination();
        osc.connect(dest);
        osc.start();
        await ctx.resume();
        stream.addTrack(dest.stream.getAudioTracks()[0]);
      }
      return stream;
    };
  }, audio);
  await btn(p, "화면 공유 미리보기").click();
}
test("빈 화면과 미리보기에서 선·점 그리기, 취소, 삭제", async ({ page: p }) => {
  await p.goto("/");
  await draw(p);
  expect(await painted(p)).toBeTruthy();
  await btn(p, "한 획 취소").click();
  expect(await painted(p)).toBeFalsy();
  await fake(p);
  await expect(btn(p, "종료")).toBeVisible();
  await p.locator("canvas").click({ position: { x: 80, y: 70 } });
  expect(await painted(p)).toBeTruthy();
  await btn(p, "전체 지우기").click();
  expect(await painted(p)).toBeFalsy();
});
test("두 브라우저 방, 채팅, 드로잉, WebRTC, 미션, 연결 종료", async ({
  page: p,
  browser,
}) => {
  test.skip(!process.env.TEST_ROOM_KEY);
  test.setTimeout(150000);
  const q = await browser.newPage({ ignoreHTTPSErrors: true });
  const gateway = spawn(process.execPath, ["lab/lan.mjs"], {
    windowsHide: true,
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    let invite = "";
    for await (const line of createInterface({ input: gateway.stdout })) {
      if (line.startsWith("Linux ")) {
        invite = line.slice(6);
        break;
      }
    }
    expect(invite).toContain("https://127.0.0.1:5174/");
    expect((await q.request.get(new URL(invite).origin)).status()).toBe(403);

    await login(p, "호스트");
    await btn(p, "방 만들기").click();
    await expect(btn(p, "보내기")).toBeVisible();
    await login(q, "친구", invite.split("#")[0] + new URL(p.url()).hash);
    await expect(q.getByText(/함께하는 방 · 2명/)).toBeVisible();
    await p.getByPlaceholder("메시지", { exact: true }).fill("반가워");
    await btn(p, "보내기").click();
    await expect(q.getByRole("log")).toContainText("반가워", {
      timeout: 20000,
    });
    await expect(q.getByRole("log")).toContainText("호스트");
    await draw(q);
    await expect.poll(() => painted(p)).toBeTruthy();
    await fake(p);
    await btn(p, "이 방에 송출").click();
    await expect
      .poll(
        () =>
          q
            .locator("video")
            .first()
            .evaluate((v: HTMLVideoElement) => v.videoWidth),
        { timeout: 10000 },
      )
      .toBeGreaterThan(0);
    await q.getByPlaceholder("미션 내용").fill("점프");
    await btn(q, "미션 제안").click();
    await btn(p, "수락").click();
    await btn(q, "성공").click();
    await expect(p.getByRole("log")).toContainText("점프 · 성공");
    await btn(p, "효과 차단").click();
    await expect(btn(q, "펜")).toBeDisabled();
    await btn(p, "송출 중지").click();
    await expect(btn(q, "소리 켜기")).toHaveCount(0);
  } finally {
    gateway.kill();
    await q.close();
  }
});
test("실시간 버퍼, 과거 영상, 클립 저장과 새로고침", async ({ page: p }) => {
  await p.goto("/");
  await fake(p);
  await btn(p, "로컬 되감기 시작").click();
  await expect(btn(p, "35초 뒤로")).toBeEnabled({ timeout: 15000 });
  await btn(p, "35초 뒤로").click();
  await expect(p.locator("video.pip")).toBeVisible();
  await p.getByPlaceholder("클립 제목").fill("첫 장면");
  await btn(p, "클립 저장").click();
  await expect(p.getByText("보관함에 저장했어요.")).toBeVisible({
    timeout: 10000,
  });
  await p.reload();
  await expect(p.getByText("첫 장면")).toBeVisible();
  if (process.env.TEST_ROOM_KEY || process.env.PLYT_WIN_TEST) {
    await btn(p, "MP4 만들기").click();
    await expect(p.getByText(/MP4 다운로드/)).toBeVisible({ timeout: 15000 });
    await expect(p.getByAltText("클립 썸네일")).toBeVisible();
  }
  await expect
    .poll(() =>
      p
        .locator("article video")
        .evaluate((v: HTMLVideoElement) => v.videoWidth),
    )
    .toBeGreaterThan(0);
});

test("원본 표시용 그림 레이어는 검은 여백과 공유 영상 자체를 제외한다", async ({
  page,
}) => {
  await page.routeWebSocket("**/lab-ink?**", (ws) => {
    ws.send("probe");
    ws.onMessage((data) => {
      if (typeof data === "string") {
        expect(data.split("|")[1].length).toBeGreaterThan(13000);
        ws.send("ready");
        return;
      }
      if (Buffer.isBuffer(data))
        page
          .evaluate(async (base) => {
            const img = new Image();
            img.src = "data:image/png;base64," + base;
            await img.decode();
            const c = document.createElement("canvas");
            c.width = img.width;
            c.height = img.height;
            const g = c.getContext("2d")!;
            g.drawImage(img, 0, 0);
            if (
              g.getImageData(80, 70, 1, 1).data[3] > 0 &&
              g.getImageData(30, 30, 1, 1).data[3] === 0
            )
              c.ownerDocument.body.dataset.ink = "ok";
          }, data.toString("base64"))
          .catch(() => {});
    });
  });
  await page.goto("/");
  await fake(page);
  await expect(page.getByText(/원본 표시 중/)).toBeVisible();
  await draw(page);
  await expect(page.locator("body")).toHaveAttribute("data-ink", "ok");
  await btn(page, "원본 표시 끄기").click();
});
test("서버 방송 중계, 서버 녹화 파일 추출과 퇴장", async ({
  page: p,
  browser,
}) => {
  test.skip(!process.env.TEST_ROOM_KEY && !process.env.PLYT_WIN_TEST);
  test.setTimeout(140000);
  const q = await browser.newPage();
  await login(p, "송출자");
  await btn(p, "방 만들기").click();
  await expect(btn(p, "보내기")).toBeVisible();
  await fake(p, true);
  await btn(p, "서버 송출 및 녹화").click();
  await expect(p.getByText("서버 송출 연결됨")).toBeVisible({
    timeout: 22000,
  });
  await login(q, "관전자");
  await btn(q, "방 만들기").click();
  await expect(q.getByText(process.env.PLYT_WIN_TEST ? /방송 대기 · 시청 0/ : /다른 방송 중계 중/)).toBeVisible();
  await expect(btn(q, "서버 방송 시청")).toBeDisabled();
  await p.getByPlaceholder("메시지", { exact: true }).fill("방 전용");
  await btn(p, "보내기").click();
  await expect(p.getByRole("log")).toContainText("방 전용", { timeout: 20000 });
  await expect(q.getByRole("log")).not.toContainText("방 전용");
  await btn(p, "초대 링크 복사").click();
  const invite = await p.getByLabel("초대 주소").inputValue();
  await btn(q, "방 나가기").click();
  const input = q.getByLabel("받은 초대 링크");
  await input.fill("https://example.invalid/" + new URL(invite).hash);
  await btn(q, "초대로 입장").click();
  await expect(q.getByText(/이 서버에서 발급한/)).toBeVisible();
  await input.fill(invite);
  await btn(q, "초대로 입장").click();
  await expect(q.getByText(/함께하는 방 · 2명/)).toBeVisible();
  await expect(q.getByRole("log")).toContainText("방 전용");
  await q.getByPlaceholder("미션 내용").fill("점프");
  await btn(q, "미션 제안").click();
  await btn(p, "수락").click();
  await btn(q, "성공").click();
  await expect(p.getByRole("log")).toContainText("점프 · 성공");
  await btn(p, "효과 차단").click();
  await expect(btn(q, "펜")).toBeDisabled();
  await btn(p, "효과 허용").click();
  await expect(btn(q, "펜")).toBeEnabled();
  await btn(q, "서버 방송 시청").click();
  await expect(q.getByText("서버 시청 연결됨")).toBeVisible({
    timeout: 22000,
  });
  await expect
    .poll(
      () =>
        q
          .locator('video[aria-label="현재 영상"]')
          .evaluate((v: HTMLVideoElement) => v.videoWidth),
      { timeout: 12000 },
    )
    .toBeGreaterThan(0);
  await expect(p.getByText(/방송 중 · 시청 1/)).toBeVisible({ timeout: 9000 });
  await expect(p.getByText(/시청 1.*소리 포함/)).toBeVisible();
  await draw(q);
  await expect.poll(() => painted(p)).toBeTruthy();
  await expect
    .poll(() =>
      q
        .locator('video[aria-label="현재 영상"]')
        .evaluate(
          (v: HTMLVideoElement) =>
            (v.srcObject as MediaStream).getAudioTracks().length,
        ),
    )
    .toBe(1);
  await expect(async () => {
    if (!(await btn(q, "편집 닫기").isVisible()))
      await btn(q, "서버 녹화 구간 불러오기").click({ timeout: 3000 });
    await expect(btn(q, "편집 닫기")).toBeVisible({ timeout: 2500 });
  }).toPass({ timeout: 22000 });
  await expect
    .poll(() =>
      q
        .locator('video[aria-label="서버 녹화 미리보기"]')
        .evaluate((v: HTMLVideoElement) => v.videoWidth),
    )
    .toBeGreaterThan(0);
  await q.getByText("다시보기와 클립 열기").click();
  await expect(
    q.frameLocator('iframe[title="다시보기와 클립"]').locator("video").first(),
  ).toBeAttached();
  await btn(q, "편집 닫기").click();
  await btn(q, "서버 시청 종료").click();
  await btn(p, "서버 송출 종료").click();
  await expect(p.getByText(/녹화 완료/)).toBeVisible({ timeout: 15000 });
  await btn(p, "서버 녹화 구간 불러오기").click();
  await expect
    .poll(
      () =>
        p
          .locator('video[aria-label="서버 녹화 미리보기"]')
          .evaluate((v: HTMLVideoElement) => v.videoWidth),
      { timeout: 15000 },
    )
    .toBeGreaterThan(0);
  const end = p.getByRole("slider", {name: /^종료 /});
  const before = Number(await end.inputValue());
  await btn(p, "끝 1초 줄이기").click();
  await expect(end).toHaveValue(String(before-1000));
  await btn(p, "전체 구간 선택").click();
  await expect(end).toHaveValue(String(before));
  await btn(p, "끝 1초 줄이기").click();
  await btn(p, "서버 클립 생성").click({ timeout: 12000 });
  await expect(p.getByText(/서버 MP4 저장/)).toBeVisible({ timeout: 22000 });
  await expect
    .poll(() =>
      p
        .locator('video[aria-label="서버 클립"]')
        .evaluate((v: HTMLVideoElement) => v.videoWidth),
    )
    .toBeGreaterThan(0);
  await q.close();
});

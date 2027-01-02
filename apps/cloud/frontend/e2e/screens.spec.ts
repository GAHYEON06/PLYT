import { test, expect } from "@playwright/test";
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 0.5 });
test("설계서 1~3 · 실제 서비스의 빈 상태와 송출 설정", async ({
  page,
}, info) => {
  test.setTimeout(180000);
  const user = { userId: "me", name: "나" },
    friend = { userId: "friend", name: "친구" };
  const room = {
    roomId: "room",
    conversationId: "chat",
    ownerId: "me",
    title: "그룹 대화방",
    lastActivityAt: new Date().toISOString(),
  };
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket("**/ws/v1", () => {});
  let registered: Record<string, string> = {};
  await page.route("**/api/v1/**", (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname.slice(7);
    if (path === "/auth/refresh") return route.fulfill({ json: { ok: false } });
    if (path === "/auth/register") registered = req.postDataJSON();
    const responses: Record<string, unknown> = {
      "/auth/register": { me: { user } },
      "/auth/names/check": {
        available:
          path !== "/auth/names/check" ||
          req.postDataJSON().name !== friend.name,
      },
      "/invites/preview": {
        ...room,
        inviter: friend,
        memberCount: 1,
        onlineCount: 1,
      },
      "/home": { recentRooms: [room], followingClips: [], liveFriends: [] },
      "/friends": { items: [{ user: friend, online: true }] },
      "/rooms/room": room,
      "/rooms/room/members": { items: [{ user }] },
      "/notifications": {
        items: [{ notificationId: "n", kind: "follow", actor: friend }],
      },
    };
    return route.fulfill({
      json: { ok: true, data: responses[path] ?? { items: [] } },
    });
  });
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const shot = async (id: string, selector: string) => {
    await expect(page.locator(selector).first()).toBeVisible({
      timeout: 12000,
    });
    await page.mouse.move(1, 1);
    await page.evaluate(async () => {
      await document.fonts.ready;
      const assets = Array.from(document.images).filter(
        (img) => img.getClientRects().length && img.getAttribute("src")?.startsWith("/design/"),
      );
      await Promise.all(assets.map((img) => img.decode()));
      for (const img of assets) {
        if (!img.naturalWidth || !img.clientWidth || !img.clientHeight)
          throw Error("이미지 크기 오류 " + img.src);
      }
    });
    await page.screenshot({
      path: info.outputPath(id + ".png"),
      animations: "disabled",
    });
  };
  await page.goto("/v1#invite=test");
  await shot("103", ".inviteWire");
  await page.goto("/v1");
  await shot("101", ".authwire");
  await btn("회원가입").click();
  await page.getByPlaceholder("이메일").fill("plyt@example.test");
  await page
    .getByPlaceholder("비밀번호", { exact: true })
    .fill("test-password");
  await page.getByPlaceholder("비밀번호 확인").fill("test-password");
  await shot("102", ".confirmPassword");
  await btn("회원가입").click();
  await expect(page.getByRole("dialog")).toContainText("약관 동의");
  await btn("확인").click();
  await page.getByRole("checkbox").check();
  await btn("회원가입").click();
  await shot("104", ".nickField");
  await page.getByLabel("닉네임", { exact: true }).fill(friend.name);
  await shot("105", ".nickError");
  await btn("랜덤 닉네임").click();
  await btn("시작하기").click();
  await shot("201", ".sideDetail .sideItem");
  await expect(page.locator(".gameStrip")).toHaveCount(0);
  expect(registered.email).toBe("plyt@example.test");
  expect(registered.password).toBe("test-password");
  await expect(page.locator(".wirehome .tile,.livewire em")).toHaveCount(0);
  await btn("알림").click();
  await expect(btn("맞팔로우")).toBeVisible();
  await shot("202", ".alertsWire article");
  await btn("알림").click();
  await page
    .locator(".sideDetail .rowTitle button[aria-label]")
    .first()
    .click();
  await shot("203", "dialog.plytAsk");
  await page.keyboard.press("Escape");
  const rows = page.locator(".sideDetail .sideItem");
  await rows.first().click({ button: "right" });
  await shot("204", ".sidePopup.room");
  await page.locator(".sidePopup.room button").first().click();
  await rows.last().click({ button: "right" });
  await btn("친구 더보기").click();
  await expect(btn("대화방에 초대하기")).toBeVisible();
  await shot("205", ".sidePopup.friend");
  await btn("신고하기").click();
  await page.locator(".reportForm input").nth(1).check();
  await shot("206", ".reportForm");
  await page.keyboard.press("Escape");
  await rows.first().click();
  await shot("301", ".memberPane");
  await page.locator(".roomheadwire").getByRole("button",{name:"라이브 시작하기"}).click();
  const publish=page.getByRole("dialog",{name:"송출할 화면 선택"});
  await expect(publish.getByRole("heading",{name:"라이브 시작하기"})).toBeVisible();
  await expect(publish.getByRole("button",{name:"게임 창",exact:true})).toHaveAttribute("aria-pressed","true");
  await shot("501",".captureOptions");
  await publish.getByRole("button",{name:"브라우저 탭",exact:true}).click();
  await expect(publish.locator(".startLive")).toHaveText("브라우저 탭 송출하기");
  await publish.getByLabel("창 닫기").click();
  await expect(page.locator(".history .msg")).toHaveCount(0);
  await page.locator(".roomTools summary").click();
  await shot("302", ".roomMenu");
  await page.locator(".roomMenu button").first().click();
  await shot("303", ".friendInviteLink");
  await page.keyboard.press("Escape");
  await btn("파일 모아보기").click();
  await shot("304", ".galleryPane");
  await btn("대화 검색").click();
  await page.getByPlaceholder("검색어 입력").fill("검색");
  await shot("305", ".chatDrawer");
  await btn("서랍 닫기").click();
  await btn("첨부").click();
  await shot("306", ".attachmenu");
  await btn("랜덤 닉네임").click();
  await expect(page.locator(".botCard h2")).not.toBeEmpty();
  await shot("307", ".botCard");
  await btn("다시 돌리기").click();
  await btn("이걸로 바꾸기").click();
  await expect(page.getByRole("dialog")).toContainText("닉네임을 바꿀까요?");
  await btn("취소").click();
  await expect(page.locator(".history .msg")).toHaveCount(0);
  expect(errors).toEqual([]);
});

import { test, expect } from "@playwright/test";

for (const width of [1280, 375]) {
  test(`프로필 태그 복사, 친구 탭 복귀와 동명 사용자 검색 (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const userId = crypto.randomUUID();
    const other = crypto.randomUUID();
    let following = false;
    await page.routeWebSocket("**/ws/v1", () => {});
    await page.route("**/api/v1/**", (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      if (path === "/api/v1/users/" + other + "/follow") {
        following = route.request().postDataJSON().following;
        return route.fulfill({ json: { ok: true, data: { done: true } } });
      }
      const data = [
        "/api/v1/me",
        "/api/v1/users/" + userId,
        "/api/v1/users/테스트#0042",
      ].includes(path)
        ? { user: { userId, name: "테스트", tag: "0042" } }
        : ["/api/v1/users/" + other, "/api/v1/users/테스트#0007"].includes(path)
          ? { user: { userId: other, name: "테스트", tag: "0007" }, following }
          : { items: [] };
      return route.fulfill({ json: { ok: true, data } });
    });
    await page.goto("/v1");
    await expect(
      page.getByRole("dialog", { name: "PLYT · 공식 BOT" }),
    ).toHaveCount(0);
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "내 프로필" }).first().click();
    const identity = page.locator(".profileBanner");
    await expect(identity.locator(".playerName")).toHaveText("테스트#0042");
    await identity.getByRole("button", { name: "닉네임#태그 복사" }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe("테스트#0042");
    const sidebar = page.locator(".channels");
    const detail = sidebar.locator(".sideDetail");
    const homeBounds = await sidebar.boundingBox();
    const checkSidebar = async () => {
      if (width < 851) return;
      await expect(page.locator(".topwire").getByRole("button", { name: "홈", exact: true })).toBeInViewport();
      await expect(detail.getByLabel("그룹 대화방 만들기")).toBeInViewport();
      expect(await sidebar.boundingBox()).toEqual(homeBounds);
    };
    await page.reload();
    await page
      .getByRole("button", { name: "친구", exact: true })
      .first()
      .click();
    const feed = page.locator(".feedwire");
    await expect(feed.locator("nav,.followActions")).toHaveCount(0);
    await expect(feed.locator(".rowTitle button")).toHaveText([
      "친구 추가",
      "친구 초대",
    ]);
    const bot = feed.getByRole("button", { name: "공식 봇 DM" });
    await expect(feed.locator(".friendRow")).toHaveCount(1);
    await expect(feed.locator(".friendRow")).toContainText("공식 BOT");
    await expect(page.locator(".sideDetail .sideItem")).toHaveCount(0);
    await checkSidebar();
    await bot.click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const dm = page.getByRole("region", { name: "PLYT · 공식 BOT" });
    await checkSidebar();
    await dm.getByText("대화방 체험").click();
    await dm.getByText("저도 같이 할래요!").click();
    await expect(dm).toContainText("초대 링크");
    for (const label of ["라이브 체험", "샘플 클립"]) {
      await dm.getByRole("button", { name: label, exact: true }).click();
      await expect(dm.locator("video")).toHaveJSProperty(
        "loop",
        label === "라이브 체험",
      );
      await expect
        .poll(() => dm.locator("video").evaluate((v) => v.videoWidth))
        .toBe(640);
    }
    await dm.getByLabel("메시지 보내기").fill("연습해 볼래요");
    await dm.getByLabel("전송").click();
    await expect(dm.getByRole("log")).toContainText("연습해 볼래요");
    await dm.getByLabel("대화 검색").click();
    await dm.getByLabel("메시지 검색").fill("연습해");
    await expect(dm.locator(".msg")).toHaveCount(1);
    await dm.getByLabel("메시지 검색").press("Escape");
    if (width < 851) await dm.getByLabel("대화 닫기").click();
    else
      await page
        .locator(".topwire")
        .getByRole("button", { name: "친구", exact: true })
        .click();
    await bot.click();
    await dm.getByLabel("대화 메뉴").click();
    await dm.getByText("이 기기에서 봇 숨기기").click();
    await expect(bot).toHaveCount(0);
    await feed.getByText("공식 봇 다시 표시").click();
    await expect(bot).toBeVisible();
    await expect(page.getByText("내 고유 ID", { exact: false })).toHaveCount(0);
    await expect(
      feed.getByRole("button", { name: "닉네임#태그 복사" }),
    ).toHaveCount(0);
    await bot.click();
    await dm.getByText("친구 추가 방법").click();
    await dm.getByText("친구 추가 열기").click();
    const input = page.getByLabel("닉네임#태그 또는 친구 초대 링크");
    await expect(input).toBeVisible();
    await page.keyboard.press("Escape");
    await feed.getByRole("button", { name: "친구 추가", exact: true }).click();
    await expect(input).toBeFocused();
    const find = page
      .locator(".addFriend")
      .getByRole("button", { name: "친구 찾기" });
    await input.fill("테스트#42");
    await find.click();
    await expect(page.locator(".addFriend [role=alert]")).toContainText(
      "숫자 4자리",
    );
    await input.fill("테스트#0042");
    await find.click();
    await expect(
      page.getByText("나 자신은 친구로 추가할 수 없어요."),
    ).toBeVisible();
    await input.fill("테스트#0007");
    await find.click();
    await expect(page.getByText("테스트#0007")).toBeVisible();
    await page.getByRole("button", { name: "팔로우", exact: true }).click();
    await expect(page.getByText(/팔로잉 중이에요/)).toBeVisible();
  });
}

for (const width of [1440, 375]) {
  test(`일반 DM 대화 영역과 입력창 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const user = { userId: crypto.randomUUID(), name: "테스트", tag: "0042" };
    const peer = { userId: crypto.randomUUID(), name: "플레이어", tag: "0123" };
    const conversationId = crypto.randomUUID();
    const attempts: string[] = [];
    await page.routeWebSocket("**/ws/v1", () => {});
    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/messages") && route.request().method() === "POST") {
        const body = route.request().postDataJSON();
        attempts.push(body.clientEventId);
        return route.fulfill({
          json:
            attempts.length === 1
              ? { ok: false, error: { code: "INVALID_INPUT" } }
              : {
                  ok: true,
                  data: {
                    messageId: "reply",
                    seq: 3,
                    text: body.text,
                    author: user,
                  },
                },
        });
      }
      const data = path.endsWith("/me")
        ? { user }
        : path.endsWith("/friends")
          ? {
              items: [
                { user: { name: "오프라인 유저", userId: "off" } },
                { user: peer, online: true },
                {
                  user: { name: "라이브 유저", userId: "live" },
                  live: { title: "연습방" },
                },
              ],
            }
          : path.endsWith("/friend-invites")
            ? { url: "https://example.test/invite" }
            : path.endsWith("/dms")
              ? { conversationId, peer }
              : path.endsWith("/messages")
                ? {
                    items: [peer, user].map((author, i) => ({
                      messageId: crypto.randomUUID(),
                      author,
                      seq: i + 1,
                      text: i ? "좋아요!" : "오늘 같이 한 판 할까요?",
                      createdAt: new Date().toISOString(),
                    })),
                  }
                : { items: [] };
      return route.fulfill({ json: { ok: true, data } });
    });
    await page.goto("/v1");
    await page
      .getByRole("button", { name: "친구", exact: true })
      .first()
      .click();
    const feed = page.locator(".feedwire");
    await expect(feed.locator(".friendIdentity > span")).toHaveText([
      "라이브 유저연습방",
      "플레이어접속 중",
      "오프라인 유저오프라인",
    ]);
    await expect(feed.getByRole("button", { name: "시청하기" })).toHaveCount(1);
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await feed.getByRole("button", { name: "친구 초대" }).click();
    await expect(page.getByLabel("가입 초대 링크")).toHaveValue(
      "https://example.test/invite",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "복사", exact: true })
      .click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe("https://example.test/invite");
    await page.keyboard.press("Escape");
    const row = feed.locator(".friendRow").filter({ hasText: peer.name });
    await row.getByRole("button", { name: "친구 메뉴" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menu").getByLabel("친구에게 메시지 보내기")).toBeVisible();
    await page.keyboard.press("Escape");
    await row.getByRole("button", { name: "DM", exact: true }).click();
    const dm = page.locator(".directDM");
    await expect(dm.locator(".msg")).toHaveCount(2);
    if (width >= 851)
      await expect(page.locator(".channels .sideDetail")).toBeInViewport();
    await expect(dm.locator(".dmDate, .msg .facewire")).toHaveCount(0);
    await dm.getByLabel("이모지").click();
    await dm.getByText("😀").click();
    await expect(dm.locator(".composer input")).toHaveValue("😀");
    await dm.locator(".composer input").press("Enter");
    await page.getByRole("button", { name: "다시 보내기" }).click();
    await expect(dm.locator(".msg.mine").last()).toContainText("😀");
    expect(attempts).toEqual([attempts[0], attempts[0]]);
    await expect(dm.locator(".composer input")).toBeInViewport();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}

test("친구 추가에서 초대 수락 후 맞팔로우한 친구와 DM 열기", async ({
  page,
}) => {
  const user = { userId: crypto.randomUUID(), name: "테스터", tag: "0420" };
  const peer = { userId: crypto.randomUUID(), name: "테스터", tag: "0240" };
  const token = crypto.randomUUID() + crypto.randomUUID();
  const conversationId = crypto.randomUUID();
  let following = false;
  await page.routeWebSocket("**/ws/v1", () => {});
  await page.route("**/api/v1/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice("/api/v1/".length);
    let data: Record<string, unknown> = { items: [] };
    if (path === "me") data = { user };
    if (path === "friend-invites/accept") {
      expect(req.postDataJSON().token).toBe(token);
      data = { inviterId: peer.userId, profileOnly: true };
    }
    if (path === "users/" + peer.userId + "/follow")
      following = req.postDataJSON().following;
    if (path === "users/" + peer.userId)
      data = { user: peer, following, mutual: following };
    if (path === "friends" && following)
      data = { items: [{ user: peer, online: true }] };
    if (path === "dms" && req.method() === "POST") {
      expect(req.postDataJSON().userId).toBe(peer.userId);
      data = { conversationId, peer };
    }
    return route.fulfill({ json: { ok: true, data } });
  });
  await page.goto("/v1");
  await page
    .locator(".topwire")
    .getByRole("button", { name: "친구", exact: true })
    .click();
  const feed = page.locator(".feedwire");
  await feed.getByRole("button", { name: "친구 추가", exact: true }).click();
  await page
    .getByLabel("닉네임#태그 또는 친구 초대 링크")
    .fill(new URL("/#friend=" + token, page.url()).href);
  await page.getByRole("button", { name: "초대 수락하고 팔로우" }).click();
  await expect(page.locator(".addFriend")).toContainText(
    "서로 팔로우 중이에요",
  );
  await page.keyboard.press("Escape");
  await expect(feed.locator(".rowTitle h2")).toHaveText("친구 1명");
  await feed.getByRole("button", { name: "DM", exact: true }).click();
  await expect(page.locator(".directDM .roomheadwire h2")).toContainText(
    peer.name,
  );
  await expect(page.locator(".directDM .composer input")).toBeInViewport();
});

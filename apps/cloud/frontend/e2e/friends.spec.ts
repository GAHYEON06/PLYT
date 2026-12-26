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
    await page.reload();
    await page
      .getByRole("button", { name: "친구", exact: true })
      .first()
      .click();
    const feed = page.locator(".feedwire");
    const tab = (name: string) =>
      feed.locator("nav").getByRole("button", { name, exact: true });
    const bot = feed.getByRole("button", { name: "공식 봇 DM" });
    await bot.click();
    const dm = page.getByRole("dialog", { name: "PLYT · 공식 BOT" });
    await dm.getByText("대화방 체험").click();
    await dm.getByText("저도 같이 할래요!").click();
    await expect(dm).toContainText("초대 링크");
    for (const label of ["라이브 체험", "샘플 클립"]) {
      await dm.getByText(label, { exact: true }).click();
      await expect(dm.locator("video")).toHaveJSProperty(
        "loop",
        label === "라이브 체험",
      );
      await expect
        .poll(() => dm.locator("video").evaluate((v) => v.videoWidth))
        .toBe(640);
    }
    await dm.getByText("이 기기에서 봇 숨기기").click();
    await expect(bot).toHaveCount(0);
    await feed.getByText("공식 봇 다시 표시").click();
    await expect(bot).toBeVisible();
    await tab("대화방").click();
    await expect(tab("대화방")).toHaveAttribute("aria-pressed", "true");
    await expect(tab("DM")).toBeVisible();
    await tab("친구").click();
    await expect(page.getByText("내 고유 ID", { exact: false })).toHaveCount(0);
    await expect(
      feed.getByRole("button", { name: "닉네임#태그 복사" }),
    ).toHaveCount(0);
    await bot.click();
    await dm.getByText("친구 추가 방법").click();
    await dm.getByText("친구 추가 열기").click();
    const input = page.getByLabel("닉네임#태그 또는 친구 초대 링크");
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

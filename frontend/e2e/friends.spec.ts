import { test, expect } from "@playwright/test";

for (const width of [1280, 375]) {
  test(`친구 → 대화방 → 친구 복귀와 고유 ID 검색 (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const userId = crypto.randomUUID();
    const other = crypto.randomUUID();
    let following = false;
    await page.routeWebSocket("**/ws/v1", () => {});
    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/users/" + other + "/follow") {
        following = route.request().postDataJSON().following;
        return route.fulfill({ json: { ok: true, data: { done: true } } });
      }
      const data =
        path === "/api/v1/me"
          ? { user: { userId, name: "테스트" } }
          : path === "/api/v1/users/" + other
            ? { user: { userId: other, name: "테스트 상대" }, following }
            : { items: [] };
      return route.fulfill({ json: { ok: true, data } });
    });
    await page.goto("/v1");
    await page
      .getByRole("button", { name: "친구", exact: true })
      .first()
      .click();
    const feed = page.locator(".feedwire");
    const tab = (name: string) =>
      feed.locator("nav").getByRole("button", { name, exact: true });
    await tab("대화방").click();
    await expect(tab("대화방")).toHaveAttribute("aria-pressed", "true");
    await expect(tab("DM")).toBeVisible();
    await tab("친구").click();
    await expect(page.getByLabel("내 고유 ID")).toHaveValue(userId);
    await feed.getByRole("button", { name: "친구 추가" }).click();
    await page.getByLabel("친구 초대 링크 또는 고유 ID").fill(other);
    await page.getByRole("button", { name: "ID로 찾기" }).click();
    await expect(page.getByText("테스트 상대")).toBeVisible();
    await page.getByRole("button", { name: "팔로우", exact: true }).click();
    await expect(page.getByText(/팔로잉 중이에요/)).toBeVisible();
  });
}

import { test, expect } from "@playwright/test";

test("홈 라이브 카드에 대화방 이름과 게임 표시", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.routeWebSocket("**/ws/v1", () => {});
  const roomId = "room";
  const streams = Array.from({ length: 5 }, (_, i) => ({
    streamId: String(i + 1),
    state: "live",
    title: "오늘은 1등 하고 만다",
    gameName: i ? "마인크래프트" : "",
    publisher: { userId: String(i + 1), name: "민지" },
  }));
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const data =
      path === "/api/v1/me"
        ? { user: { userId: "me", name: "나" } }
        : path === "/api/v1/home"
          ? {
              recentRooms: [
                { roomId, title: "코어기피해요", conversationId: "chat" },
              ],
              liveFriends: [{ roomId, liveId: "live", streams }],
              followingClips: [],
            }
          : { items: [] };
    return route.fulfill({ json: { ok: true, data } });
  });
  await page.goto("/v1");
  const cards = page.locator(".wirehome .livewire button");
  await expect(cards).toHaveCount(5);
  await expect(cards.first().locator(".liveRoomLabel")).toHaveText(
    "코어기피해요",
  );
  await expect(cards.first().locator("small")).not.toContainText("·");
  await expect(cards.last()).toContainText("민지 · 마인크래프트");
  await page.screenshot({ path: info.outputPath("livehome.png") });
});

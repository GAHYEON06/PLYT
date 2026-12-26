import test from "node:test";
import assert from "node:assert/strict";
import { windowAt, validClip, fit, point, stopCapture } from "../src/media.ts";
import { clipRequest, submitClip } from "../src/api.ts";

const bounds = windowAt(180000);
const cut = { startMs: 145000, endMs: 165000 };
test("방송 시작 직후 음수 방지", () =>
  assert.deepEqual(windowAt(20000), { startMs: 0, endMs: 20000 }));
test("무료 120초 범위", () =>
  assert.deepEqual(bounds, { startMs: 60000, endMs: 180000 }));
test("300초 범위", () => assert.equal(windowAt(400000, 300).startMs, 100000));
test("잘못된 방송 시각 거절", () => assert.throws(() => windowAt(NaN)));
test("35초 전부터 15초 전까지 선택", () =>
  assert.deepEqual(clipRequest("e", "r", cut, bounds), {
    editId: "e",
    requestId: "r",
    ...cut,
  }));
test("범위 초과 및 역전 거절", () => {
  for (const [startMs, endMs] of [
    [0, 90000],
    [60000, 180001],
    [80000, 70000],
    [80000, 80000],
  ])
    assert.throws(() => clipRequest("e", "r", { startMs, endMs }, bounds));
});
test("누락 구간과 경계 구분", () => {
  assert.equal(validClip(cut, bounds, [cut]), false);
  assert.equal(
    validClip(cut, bounds, [{ startMs: 165000, endMs: 170000 }]),
    true,
  );
});
test("상하 여백 제외", () =>
  assert.equal(point(200, 20, fit(400, 400, 1600, 900)), null));
test("좌우 여백 제외", () =>
  assert.equal(point(20, 200, fit(800, 400, 400, 400)), null));
test("리사이즈 후 중앙 좌표 유지", () => {
  for (const w of [320, 640, 1920])
    assert.deepEqual(point(w / 2, 200, fit(w, 400, 1280, 720)), {
      x: 0.5,
      y: 0.5,
    });
});
test("영상 로드 전 그리기 무시", () =>
  assert.equal(point(0, 0, fit(400, 300, 0, 0)), null));
test("영상과 음성 트랙 정리", () => {
  let n = 0;
  stopCapture({ getTracks: () => [1, 2].map(() => ({ stop: () => n++ })) });
  assert.equal(n, 2);
});
test("클립 작업 응답 및 권한 오류", async (t) => {
  const body = clipRequest("e", "r", cut, bounds);
  const ok = { jobId: "j", status: "pending" };
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(ok),
  );
  assert.deepEqual(await submitClip("/api/", body), ok);
  assert.equal(fetch.mock.calls[0].arguments[0], "/api/clips");
  fetch.mock.mockImplementation(async () =>
    Response.json({ error: { code: "DENIED" } }, { status: 403 }),
  );
  await assert.rejects(submitClip("/api", body), /DENIED/);
});

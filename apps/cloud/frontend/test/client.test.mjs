import test from "node:test";
import assert from "node:assert/strict";
import { createClient, ApiFailure } from "../src/client.ts";
test("검색어 및 사용자 ID 인코딩, 쿠키 전달, 응답 처리", async (t) => {
  const f = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ success: true, data: [] }),
  );
  const api = createClient("/api/");
  assert.deepEqual(await api.search("나&너"), []);
  await api.relation("a/b", "follow", false);
  assert.equal(
    f.mock.calls[0].arguments[0],
    "/api/users/search?q=" + encodeURIComponent("나&너"),
  );
  const [url, init] = f.mock.calls[1].arguments;
  assert.equal(url, "/api/users/a%2Fb/follow");
  assert.equal(init.method, "DELETE");
  assert.equal(init.credentials, "include");
});
test("만료 초대는 자동 재시도하지 않음", async (t) => {
  const f = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { code: "EXPIRED" } }, { status: 410 }),
  );
  await assert.rejects(
    createClient().accept("one"),
    (e) => e instanceof ApiFailure && e.code === "EXPIRED" && e.status === 410,
  );
  assert.equal(f.mock.calls.length, 1);
});
test("빈 성공 응답 및 연결 취소", async (t) => {
  t.mock.method(globalThis, "fetch", async (_, init) => {
    init.signal.throwIfAborted();
    return new Response(null, { status: 204 });
  });
  await createClient().logout();
  await assert.rejects(createClient("/api", AbortSignal.abort()).me(), {
    name: "AbortError",
  });
});

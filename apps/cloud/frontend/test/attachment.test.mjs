import test from "node:test";
import assert from "node:assert/strict";
import { makeAdapter } from "../src/supabase.ts";

test("첨부 삭제는 요청 경로나 웹 본문의 파일과 대화방 ID만 전달한다", async () => {
  const ids = { conversationId: "room", fileId: "file" };
  const adapter = makeAdapter({ auth: {} }, "", "", undefined, async (op, data) => {
    assert.equal(op, 113);
    assert.deepEqual(data, ids);
    return { done: true };
  });
  for (const [params, body] of [
    [ids, undefined],
    [{}, { ...ids, sender: "ignored" }],
    [ids, { fileId: "wrong", objectKey: "ignored" }],
  ]) {
    assert.deepEqual(await adapter.cloudRequest(113, params, body, {}), { done: true });
  }
});

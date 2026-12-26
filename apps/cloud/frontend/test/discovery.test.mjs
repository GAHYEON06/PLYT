import test from "node:test";
import assert from "node:assert/strict";
import { ranked, mergeReads, nickname } from "../src/discovery.ts";
test("pinned rooms precede frequent visits then recent streams", () => {
  const lives = ["a", "b", "c", "d"].map((roomId, i) => ({
    roomId,
    startedAt: String(i),
  }));
  assert.deepEqual(
    ranked(lives, { a: { visits: 6 }, b: { pin: true } }).map((x) => x.roomId),
    ["b", "a", "d", "c"],
  );
  assert.equal(lives[0].roomId, "a");
});
test("stale receipts cannot overwrite newer websocket events", () => {
  assert.deepEqual(
    mergeReads({ a: 4 }, [
      { userId: "a", lastReadSeq: 2 },
      { userId: "b", lastReadSeq: 3 },
    ]),
    { a: 4, b: 3 },
  );
});
test("generated nicknames fit profile constraints", () =>
  assert.match(nickname(), /^.{2,20}$/));

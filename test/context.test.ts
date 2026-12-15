import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateTokens, trimHistory } from "../src/context.js";
import type { StoredMessage } from "../src/memory.js";

function message(content: string, ts = 1): StoredMessage {
  return { role: "user", content, ts };
}

test("estimates tokens from characters", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("abcde"), 2);
});

test("keeps the most recent history within the budget", () => {
  const history = [message("a".repeat(40)), message("b".repeat(40)), message("c".repeat(40))];
  const trimmed = trimHistory(history, 40);
  assert.deepEqual(
    trimmed.map((entry) => entry.content.length),
    [40, 40],
  );
});

test("returns everything when the budget is disabled", () => {
  const history = [message("a"), message("b")];
  assert.deepEqual(trimHistory(history, 0), history);
});

test("drops history when even the newest message is over budget", () => {
  const history = [message("old"), message("z".repeat(1000))];
  assert.deepEqual(trimHistory(history, 1), []);
});

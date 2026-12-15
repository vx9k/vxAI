import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMemoryContext, estimateTokens, retrieveArchived, searchTerms, trimHistory } from "../src/context.js";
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

test("extracts useful search terms", () => {
  assert.deepEqual(searchTerms("the cat and the kitten"), ["cat", "kitten"]);
});

test("retrieves archived messages by keyword overlap", () => {
  const archive = [
    { ...message("we talked about cats yesterday"), ts: 1 },
    { ...message("the weather is nice"), ts: 2 },
    { ...message("my cat likes tuna"), ts: 3 },
  ];
  const retrieved = retrieveArchived(archive, "what did we say about cat food?", 2);
  assert.deepEqual(
    retrieved.map((entry) => entry.content),
    ["my cat likes tuna", "we talked about cats yesterday"],
  );
});

test("builds a compact memory context block", () => {
  const context = buildMemoryContext({
    summary: "they like cats",
    channelFacts: ["the channel is about pets"],
    userFacts: ["the user is alex"],
    retrieved: [{ ...message("we discussed cat food"), role: "assistant" }],
  });
  assert.match(context, /conversation summary so far/);
  assert.match(context, /durable facts about this channel/);
  assert.match(context, /private notes about the current user/);
  assert.match(context, /relevant older messages/);
});

test("returns no memory block when there is nothing to add", () => {
  assert.equal(
    buildMemoryContext({ summary: null, channelFacts: [], userFacts: [], retrieved: [] }),
    "",
  );
});

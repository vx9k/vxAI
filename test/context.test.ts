import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildMemoryContext,
  describeAge,
  describeSituation,
  estimateTokens,
  rankFacts,
  retrieveArchived,
  scopeToAuthor,
  searchTerms,
  trimHistory,
  withAges,
} from "../src/context.js";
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

test("describes message age and stays quiet when fresh", () => {
  const now = 10_000_000;
  assert.equal(describeAge(now - 30_000, now), null);
  assert.equal(describeAge(now - 5 * 60_000, now), "5m ago");
  assert.equal(describeAge(now - 3 * 3_600_000, now), "3h ago");
  assert.equal(describeAge(now - 2 * 86_400_000, now), "2d ago");
  assert.equal(describeAge(Number.NaN, now), null);
});

test("prefixes only stale history entries with their age", () => {
  const now = 10_000_000;
  const withAgesNow = withAges(
    [
      { role: "user", content: "[ada]: fresh", ts: now - 1_000 },
      { role: "user", content: "[ada]: old", ts: now - 2 * 3_600_000 },
    ],
    now,
  );
  assert.deepEqual(
    withAgesNow.map((entry) => entry.content),
    ["[ada]: fresh", "(2h ago) [ada]: old"],
  );
});

test("scopes history to the current speaker and the bot", () => {
  const history: StoredMessage[] = [
    { role: "user", content: "[bob]: unrelated", ts: 1, authorId: "u2" },
    { role: "assistant", content: "hey bob", ts: 2, authorId: null },
    { role: "user", content: "[ada]: mine", ts: 3, authorId: "u1" },
    { role: "user", content: "[ghost]: legacy", ts: 4, authorId: null },
  ];
  assert.deepEqual(
    scopeToAuthor(history, "u1").map((entry) => entry.content),
    ["hey bob", "[ada]: mine"],
  );
  assert.deepEqual(
    scopeToAuthor(history, null).map((entry) => entry.content),
    ["hey bob"],
  );
});

test("retrieveArchived can ignore other people's archived turns", () => {
  const archive: StoredMessage[] = [
    { role: "user", content: "bob talked about cat food", ts: 1, authorId: "u2" },
    { role: "assistant", content: "cat food came up", ts: 2, authorId: null },
    { role: "user", content: "ada asked about cat food", ts: 3, authorId: "u1" },
  ];
  assert.deepEqual(
    retrieveArchived(archive, "cat food", 3, "u1").map((entry) => entry.content),
    ["ada asked about cat food", "cat food came up"],
  );
});

test("ranks facts by relevance and prefers recent ones when nothing matches", () => {
  const facts = ["likes tea", "lives in lisbon", "plays guitar", "has a cat"];
  assert.deepEqual(rankFacts(facts, "what about my cat?", 2), ["has a cat", "plays guitar"]);
  assert.deepEqual(rankFacts(facts, "nothing relevant here at all", 2), ["has a cat", "plays guitar"]);
  assert.deepEqual(rankFacts(facts, "anything", 0), []);
  assert.deepEqual(rankFacts(["one"], "anything", 5), ["one"]);
});

test("describes the situation for a guild channel and a dm", () => {
  const guild = describeSituation({
    now: 0,
    isDM: false,
    channelName: "general",
    guildName: "vx hq",
    participants: [{ name: "Alice", id: "u1" }],
  });
  assert.match(guild, /current time: 1970-01-01T00:00:00.000Z/);
  assert.match(guild, /this is #general in the server vx hq\./);
  assert.match(guild, /Alice \(id u1\)/);

  const dm = describeSituation({
    now: 0,
    isDM: true,
    channelName: "general",
    guildName: "vx hq",
    participants: [],
  });
  assert.match(dm, /this is a direct message\./);
  assert.doesNotMatch(dm, /#general/);
  assert.doesNotMatch(dm, /people named/);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { splitForChat } from "../src/messages.js";

test("splits paragraphs into separate chat messages", () => {
  assert.deepEqual(splitForChat("first thought\n\nsecond thought", 3), ["first thought", "second thought"]);
});

test("keeps code fences together and respects the max message count", () => {
  const text = ["one", "", "```", "a", "", "b", "```", "", "two", "", "three"].join("\n");
  assert.deepEqual(splitForChat(text, 2), [
    "one",
    ["```", "a", "", "b", "```", "", "two", "", "three"].join("\n"),
  ]);
});

test("returns one block when splitting is disabled or there are no blank lines", () => {
  assert.deepEqual(splitForChat("first\n\nsecond", 1), ["first\n\nsecond"]);
  assert.deepEqual(splitForChat("no blank lines here", 3), ["no blank lines here"]);
  assert.deepEqual(splitForChat("   ", 3), []);
});

test("keeps short replies in one message when a minimum is set", () => {
  assert.deepEqual(splitForChat("first\n\nsecond", 3, 200), ["first\n\nsecond"]);
});

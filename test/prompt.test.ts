import assert from "node:assert/strict";
import { test } from "node:test";
import { composeSystemPrompt } from "../src/prompt.js";

const base = "you are vxai, a reliable companion.";

test("off keeps the base prompt and adds current capabilities", () => {
  const prompt = composeSystemPrompt(base, "off");
  assert.ok(prompt.startsWith(base));
  assert.match(prompt, /current capabilities/i);
  assert.match(prompt, /image: https:\/\//);
  assert.match(prompt, /ignore it/i);
});

test("sassy allows dry comebacks but not profanity", () => {
  const prompt = composeSystemPrompt(base, "sassy");
  assert.match(prompt, /sarcastic/i);
  assert.match(prompt, /never use slurs/i);
  assert.doesNotMatch(prompt, /fuck you too/);
});

test("profane allows non-hateful profanity and still forbids slurs and threats", () => {
  const prompt = composeSystemPrompt(base, "profane");
  assert.match(prompt, /fuck you too/);
  assert.match(prompt, /never use slurs|do not repeat it/i);
  assert.match(prompt, /never threaten/i);
  assert.doesNotMatch(prompt, /racial|homophobic/i);
});

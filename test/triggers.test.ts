import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clipInput,
  isNameAddress,
  isStopPhrase,
  formatUserContent,
  isAllowedScope,
  parseCommand,
  shouldRespond,
  splitMessage,
  stripBotMention,
  type TriggerInput,
} from "../src/triggers.js";

function baseInput(overrides: Partial<TriggerInput> = {}): TriggerInput {
  return {
    isDM: false,
    guildId: "g1",
    channelId: "c1",
    mentioned: false,
    named: false,
    inConversationWindow: false,
    repliedToBot: false,
    respondToAll: false,
    allowedGuildIds: new Set(),
    allowedChannelIds: new Set(),
    ...overrides,
  };
}

test("parseCommand parses prefix commands", () => {
  assert.deepEqual(parseCommand("!reset", "!"), { name: "reset", args: "" });
  assert.deepEqual(parseCommand("!RESET  now please", "!"), { name: "reset", args: "now please" });
  assert.deepEqual(parseCommand("/help me", "/"), { name: "help", args: "me" });
  assert.equal(parseCommand("hello", "!"), null);
  assert.equal(parseCommand("!", "!"), null);
  assert.deepEqual(parseCommand("! reset", "!"), { name: "reset", args: "" });
  assert.equal(parseCommand("!reset", ""), null);
});

test("stripBotMention removes mention formats", () => {
  assert.equal(stripBotMention("<@123> hello there", "123"), "hello there");
  assert.equal(stripBotMention("hey <@!123>  friend", "123"), "hey friend");
  assert.equal(stripBotMention("<@999> hello", "123"), "<@999> hello");
  assert.equal(stripBotMention("<@123>", "123"), "");
});

test("shouldRespond applies DM, mention, reply and allowlist rules", () => {
  assert.equal(shouldRespond(baseInput({ isDM: true })), true);
  assert.equal(shouldRespond(baseInput()), false);
  assert.equal(shouldRespond(baseInput({ mentioned: true })), true);
  assert.equal(shouldRespond(baseInput({ repliedToBot: true })), true);
  assert.equal(shouldRespond(baseInput({ respondToAll: true })), true);

  assert.equal(shouldRespond(baseInput({ mentioned: true, allowedGuildIds: new Set(["g1"]) })), true);
  assert.equal(shouldRespond(baseInput({ mentioned: true, allowedGuildIds: new Set(["g2"]) })), false);
  assert.equal(shouldRespond(baseInput({ mentioned: true, allowedChannelIds: new Set(["c2"]) })), false);
  assert.equal(shouldRespond(baseInput({ isDM: true, allowedChannelIds: new Set(["c2"]) })), false);
});

test("isNameAddress only triggers on clear vocatives", () => {
  assert.equal(isNameAddress("vxai", "vxai"), true);
  assert.equal(isNameAddress("  vxai?  ", "vxai"), true);
  assert.equal(isNameAddress("hey vxai, you there?", "vxai"), true);
  assert.equal(isNameAddress("vxai, you there?", "vxai"), true);
  assert.equal(isNameAddress("vxai you there?", "vxai"), true);
  assert.equal(isNameAddress("hello VXAI", "vxai"), true);
  assert.equal(isNameAddress("vxai is a bot", "vxai"), false);
  assert.equal(isNameAddress("i like vxai", "vxai"), false);
  assert.equal(isNameAddress("`vxai` is in code", "vxai"), false);
  assert.equal(isNameAddress("https://example.com/vxai", "vxai"), false);
  assert.equal(isNameAddress("hey there", "vxai"), false);
});

test("detects explicit stop phrases", () => {
  assert.equal(isStopPhrase("stop"), true);
  assert.equal(isStopPhrase("please stop replying!"), true);
  assert.equal(isStopPhrase("that's all"), true);
  assert.equal(isStopPhrase("vxai stop", "vxai"), true);
  assert.equal(isStopPhrase("stop vxai", "vxai"), true);
  assert.equal(isStopPhrase("stop the music", "vxai"), false);
  assert.equal(isStopPhrase("i stopped by the store"), false);
});

test("shouldRespond treats an addressed name as a trigger", () => {
  assert.equal(shouldRespond(baseInput({ named: true })), true);
});

test("shouldRespond accepts an active conversation window", () => {
  assert.equal(shouldRespond(baseInput({ inConversationWindow: true })), true);
});

test("isAllowedScope ignores guild allowlist for DMs", () => {
  assert.equal(isAllowedScope(baseInput({ isDM: true, guildId: null, allowedGuildIds: new Set(["g2"]) })), true);
  assert.equal(isAllowedScope(baseInput({ allowedGuildIds: new Set(["g1"]) })), true);
  assert.equal(isAllowedScope(baseInput({ guildId: null, allowedGuildIds: new Set(["g1"]) })), false);
});

test("formatUserContent labels the speaker and cleans newlines", () => {
  assert.equal(formatUserContent("Ada\nLovelace", "  hi  "), "[Ada Lovelace]: hi");
  assert.equal(formatUserContent("   ", "hi"), "[user]: hi");
});

test("clipInput truncates long input", () => {
  assert.equal(clipInput("short", 10), "short");
  const clipped = clipInput("0123456789abcdef", 10);
  assert.ok(clipped.startsWith("0123456789"));
  assert.ok(clipped.endsWith("[message truncated]"));
});

test("splitMessage respects the limit and keeps all content", () => {
  assert.deepEqual(splitMessage("  hello  "), ["hello"]);
  assert.deepEqual(splitMessage(""), []);

  const paragraphs = Array.from({ length: 12 }, (_, i) => `Paragraph ${i}: ${"word ".repeat(30)}`).join("\n\n");
  const chunks = splitMessage(paragraphs, 200);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 200, `chunk too long: ${chunk.length}`);
    assert.ok(chunk.length > 0);
  }
  assert.ok((chunks.at(-1) ?? "").endsWith("…"));

  const hard = splitMessage("a".repeat(500), 100);
  assert.equal(hard.length, 5);
  assert.ok(hard.every((chunk) => chunk.length <= 100));
});

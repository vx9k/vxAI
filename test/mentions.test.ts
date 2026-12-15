import assert from "node:assert/strict";
import { test } from "node:test";
import { displayNameOf, resolveMentions, type MentionUser } from "../src/mentions.js";

const alice: MentionUser = { id: "u1", username: "alice", globalName: "Alice" };
const bob: MentionUser = { id: "u2", username: "bob_99", globalName: null };

test("resolves user mentions to their global name", () => {
  assert.equal(resolveMentions("hey <@u1>, look", [alice, bob]), "hey @Alice, look");
});

test("falls back to the username and handles the legacy <@!id> form", () => {
  assert.equal(resolveMentions("<@!u2> ping", [alice, bob]), "@bob_99 ping");
});

test("leaves unknown mentions readable instead of leaking a snowflake", () => {
  assert.equal(resolveMentions("<@u9> and <@!u8>", [alice]), "@someone and @someone");
  assert.equal(resolveMentions("no mentions here", [alice]), "no mentions here");
  assert.equal(resolveMentions("", [alice]), "");
});

test("resolves role mentions with and without a cached role name", () => {
  const roles = new Map([["r1", "moderators"]]);
  assert.equal(resolveMentions("<@&r1> help", [], roles), "@moderators help");
  assert.equal(resolveMentions("<@&r2> help", [], roles), "@a role help");
});

test("does not confuse role markup with user markup", () => {
  const roles = new Map([["r1", "mods"]]);
  assert.equal(resolveMentions("<@&r1> and <@u1>", [alice], roles), "@mods and @Alice");
});

test("display names are single-line and bounded", () => {
  assert.equal(displayNameOf({ id: "u3", username: "carol", globalName: "carol\nx" }), "carol x");
  assert.equal(displayNameOf({ id: "u4", username: "", globalName: null }), "unknown");
  const long = displayNameOf({ id: "u5", username: "x".repeat(80), globalName: null });
  assert.equal(long.length, 40);
  assert.ok(long.endsWith("…"));
});

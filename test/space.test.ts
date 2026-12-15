import assert from "node:assert/strict";
import { test } from "node:test";
import type { Channel, Guild, Message } from "@fluxerjs/core";
import { formatChannelInfo, formatGuildInfo, formatPinnedMessages } from "../src/space.js";

function guild(overrides: Record<string, unknown> = {}): Guild {
  return {
    id: "g1",
    name: "cat server",
    createdAt: new Date("2024-05-06T00:00:00.000Z"),
    memberCount: 120,
    onlineCount: 14,
    features: ["COMMUNITY", "NEWS"],
    vanityURLCode: null,
    ...overrides,
  } as unknown as Guild;
}

test("formats public guild metadata", () => {
  const text = formatGuildInfo(guild());
  assert.match(text, /\*\*cat server\*\*/);
  assert.match(text, /created: 2024-05-06/);
  assert.match(text, /members: 120 \(14 online\)/);
  assert.match(text, /features: COMMUNITY, NEWS/);
  assert.doesNotMatch(text, /owner/i);
});

test("omits unknown guild counts and empty features", () => {
  const text = formatGuildInfo(guild({ memberCount: null, onlineCount: null, features: [] }));
  assert.doesNotMatch(text, /members:/);
  assert.doesNotMatch(text, /features:/);
});

function textChannel(overrides: Record<string, unknown> = {}): Channel {
  return {
    id: "c1",
    name: "general",
    createdAt: new Date("2024-06-07T00:00:00.000Z"),
    topic: "talk about cats",
    rateLimitPerUser: 5,
    nsfw: false,
    parentId: "cat",
    isThread: () => false,
    isDM: () => false,
    isText: () => true,
    ...overrides,
  } as unknown as Channel;
}

test("formats text channel metadata", () => {
  const text = formatChannelInfo(textChannel());
  assert.match(text, /\*\*#general\*\*/);
  assert.match(text, /topic: talk about cats/);
  assert.match(text, /slowmode: 5s/);
  assert.match(text, /category: `cat`/);
  assert.doesNotMatch(text, /nsfw: yes/);
});

test("formats thread metadata instead of text-channel fields", () => {
  const text = formatChannelInfo(
    textChannel({
      name: "cat chat",
      archived: true,
      messageCount: 42,
      isThread: () => true,
      isText: () => false,
    }),
  );
  assert.match(text, /type: thread/);
  assert.match(text, /archived: yes/);
  assert.match(text, /messages: 42/);
  assert.match(text, /parent: `cat`/);
});

function pinned(overrides: Record<string, unknown> = {}): Message {
  return {
    content: "the cat picture thread",
    author: { username: "ada", globalName: "Ada" },
    createdAt: new Date("2025-01-02T00:00:00.000Z"),
    attachments: new Map(),
    ...overrides,
  } as unknown as Message;
}

test("lists pinned messages with authors and dates", () => {
  const text = formatPinnedMessages([pinned(), pinned({ content: "", attachments: new Map([["a", {}]]) })]);
  assert.match(text, /pinned messages \(2\)/);
  assert.match(text, /\*\*Ada\*\* \(2025-01-02\): the cat picture thread/);
  assert.match(text, /\(attachment\)/);
});

test("reports an empty pinned list and respects the limit", () => {
  assert.equal(formatPinnedMessages([]), "no pinned messages here.");

  const many = Array.from({ length: 8 }, (_, index) => pinned({ content: `pin ${index}` }));
  const text = formatPinnedMessages(many, 3);
  assert.match(text, /pinned messages \(3\)/);
  assert.doesNotMatch(text, /pin 3/);
});

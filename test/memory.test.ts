import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ConversationMemory } from "../src/memory.js";

test("trims history to maxMessages", () => {
  const memory = new ConversationMemory({ path: null, maxMessages: 3, ttlMs: 0, maxChannels: 10 });
  for (let i = 0; i < 5; i += 1) {
    memory.add("channel", { role: "user", content: `msg-${i}`, ts: i });
  }
  const history = memory.history("channel");
  assert.equal(history.length, 3);
  assert.deepEqual(
    history.map((entry) => entry.content),
    ["msg-2", "msg-3", "msg-4"],
  );
});

test("appendTurn stores user and assistant messages", () => {
  const memory = new ConversationMemory({ path: null, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
  memory.appendTurn("c1", "[Ada]: hi", "hello!");
  assert.deepEqual(
    memory.history("c1").map((entry) => [entry.role, entry.content]),
    [
      ["user", "[Ada]: hi"],
      ["assistant", "hello!"],
    ],
  );
});

test("disables storage when maxMessages is 0", () => {
  const memory = new ConversationMemory({ path: null, maxMessages: 0, ttlMs: 0, maxChannels: 10 });
  memory.appendTurn("c1", "hi", "hello");
  assert.deepEqual(memory.history("c1"), []);
});

test("reset forgets one channel", () => {
  const memory = new ConversationMemory({ path: null, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
  memory.appendTurn("c1", "a", "b");
  memory.appendTurn("c2", "c", "d");
  assert.equal(memory.reset("c1"), true);
  assert.equal(memory.reset("c1"), false);
  assert.deepEqual(memory.history("c1"), []);
  assert.equal(memory.history("c2").length, 2);
});

test("drops expired messages based on ttl", () => {
  let now = 10_000;
  const memory = new ConversationMemory({
    path: null,
    maxMessages: 10,
    ttlMs: 1000,
    maxChannels: 10,
    now: () => now,
  });
  memory.add("c1", { role: "user", content: "old", ts: 5_000 });
  now = 7_000;
  assert.deepEqual(memory.history("c1"), []);
  memory.add("c1", { role: "user", content: "new", ts: 6_500 });
  assert.deepEqual(
    memory.history("c1").map((entry) => entry.content),
    ["new"],
  );
});

test("evicts least recently updated channels", () => {
  const memory = new ConversationMemory({ path: null, maxMessages: 10, ttlMs: 0, maxChannels: 2 });
  memory.add("c1", { role: "user", content: "1", ts: 1 });
  memory.add("c2", { role: "user", content: "2", ts: 2 });
  memory.add("c3", { role: "user", content: "3", ts: 3 });
  assert.equal(memory.history("c1").length, 0);
  assert.equal(memory.history("c2").length, 1);
  assert.equal(memory.history("c3").length, 1);
});

test("persists and reloads history atomically", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vxai-memory-"));
  const path = join(dir, "nested", "memory.json");

  try {
    const first = new ConversationMemory({ path, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
    first.appendTurn("c1", "[Ada]: remember me", "always");
    await first.close();

    const raw = JSON.parse(await readFile(path, "utf8")) as { version: number; channels: Record<string, unknown> };
    assert.equal(raw.version, 4);
    assert.ok(raw.channels.c1);

    const second = new ConversationMemory({ path, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
    second.load();
    assert.deepEqual(
      second.history("c1").map((entry) => entry.content),
      ["[Ada]: remember me", "always"],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("archives old memory versions instead of loading stale capability claims", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vxai-memory-"));
  const path = join(dir, "memory.json");

  try {
    await writeFile(
      path,
      JSON.stringify({
        version: 1,
        channels: {
          c1: {
            updatedAt: 1,
            messages: [{ role: "assistant", content: "i can't send images", ts: 1 }],
          },
        },
      }),
      "utf8",
    );
    const memory = new ConversationMemory({ path, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
    memory.load();
    assert.deepEqual(memory.history("c1"), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("migrates version 2 memory to the current schema", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vxai-memory-"));
  const path = join(dir, "memory.json");

  try {
    await writeFile(
      path,
      JSON.stringify({
        version: 2,
        channels: {
          c1: {
            updatedAt: 1,
            messages: [{ role: "user", content: "keep me", ts: 1 }],
          },
        },
      }),
      "utf8",
    );
    const memory = new ConversationMemory({ path, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
    memory.load();
    assert.deepEqual(
      memory.history("c1").map((entry) => entry.content),
      ["keep me"],
    );
    await memory.flush();
    const raw = JSON.parse(await readFile(path, "utf8")) as { version: number };
    assert.equal(raw.version, 4);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("archives overflow and tracks pending summary messages", () => {
  const memory = new ConversationMemory({
    path: null,
    maxMessages: 1,
    maxArchiveMessages: 10,
    ttlMs: 0,
    maxChannels: 10,
  });
  for (let i = 0; i < 4; i += 1) {
    memory.add("c1", { role: "user", content: `m${i}`, ts: i + 1 });
  }
  assert.deepEqual(
    memory.history("c1").map((entry) => entry.content),
    ["m3"],
  );
  assert.deepEqual(
    memory.archived("c1").map((entry) => entry.content),
    ["m0", "m1", "m2"],
  );
  assert.equal(memory.pendingSummary("c1").length, 3);

  memory.setSummary("c1", "they talked about m0-m2", 3);
  assert.equal(memory.summary("c1"), "they talked about m0-m2");
  assert.equal(memory.pendingSummary("c1").length, 0);
});

test("stores channel and user facts, deduplicates, and resets only the channel", () => {
  const memory = new ConversationMemory({ path: null, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
  assert.equal(memory.addChannelFact("c1", "likes cats"), true);
  assert.equal(memory.addChannelFact("c1", "likes cats"), false);
  assert.equal(memory.addUserFact("u1", "is alex"), true);
  assert.deepEqual(memory.channelFacts("c1"), ["likes cats"]);
  assert.deepEqual(memory.userFacts("u1"), ["is alex"]);

  memory.reset("c1");
  assert.deepEqual(memory.channelFacts("c1"), []);
  assert.deepEqual(memory.userFacts("u1"), ["is alex"]);
});

test("recovers from a corrupt memory file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vxai-memory-"));
  const path = join(dir, "memory.json");

  try {
    await writeFile(path, "{not valid json", "utf8");
    const memory = new ConversationMemory({ path, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
    assert.doesNotThrow(() => memory.load());
    assert.deepEqual(memory.history("c1"), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("stores and restores author ids across a reload", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vxai-memory-"));
  const path = join(dir, "memory.json");

  try {
    const first = new ConversationMemory({ path, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
    first.appendTurn("c1", "[Ada]: hi", "hello", "u1");
    await first.close();

    const second = new ConversationMemory({ path, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
    second.load();
    assert.deepEqual(
      second.history("c1").map((entry) => [entry.content, entry.authorId]),
      [
        ["[Ada]: hi", "u1"],
        ["hello", null],
      ],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("migrates version 3 memory to the current schema without attributing old turns", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vxai-memory-"));
  const path = join(dir, "memory.json");

  try {
    await writeFile(
      path,
      JSON.stringify({
        version: 3,
        channels: {
          c1: { updatedAt: 1, messages: [{ role: "user", content: "keep me", ts: 1 }], facts: ["a fact"] },
        },
        users: { u1: { updatedAt: 1, facts: ["likes tea"] } },
      }),
      "utf8",
    );
    const memory = new ConversationMemory({ path, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
    memory.load();
    assert.deepEqual(
      memory.history("c1").map((entry) => [entry.content, entry.authorId]),
      [["keep me", null]],
    );
    assert.deepEqual(memory.userFacts("u1"), ["likes tea"]);
    await memory.flush();
    const raw = JSON.parse(await readFile(path, "utf8")) as { version: number };
    assert.equal(raw.version, 4);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("archives a memory file from an unknown schema", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vxai-memory-"));
  const path = join(dir, "memory.json");

  try {
    await writeFile(path, JSON.stringify({ version: 99, channels: { c1: { messages: [] } } }), "utf8");
    const memory = new ConversationMemory({ path, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
    memory.load();
    assert.deepEqual(memory.history("c1"), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

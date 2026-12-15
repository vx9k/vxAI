import assert from "node:assert/strict";
import { test } from "node:test";
import type { Client, Message } from "@fluxerjs/core";
import { ConversationMemory } from "../src/memory.js";
import type { ChatToolCall } from "../src/openrouter.js";
import { TOOL_DEFINITIONS, executeToolCall } from "../src/tools.js";

function toolCall(name: string, args: Record<string, unknown>, id = "call_1"): ChatToolCall {
  return { id, type: "function", function: { name, arguments: JSON.stringify(args) } };
}

function fakeContext(overrides: { message?: Record<string, unknown>; client?: Record<string, unknown> } = {}) {
  const activeThreads = new Set<string>();
  const memory = new ConversationMemory({ path: null, maxMessages: 10, ttlMs: 0, maxChannels: 10 });
  const message = {
    content: "hello",
    channelId: "c1",
    author: { id: "u1" },
    referencedMessage: null,
    react: async () => undefined,
    startThread: async () => ({ id: "t1", toString: () => "<#t1>", send: async () => undefined }),
    ...overrides.message,
  };
  const client = {
    searchMessages: async () => ({ messages: [], total: 0 }),
    ...overrides.client,
  };
  return {
    context: {
      message: message as unknown as Message,
      client: client as unknown as Client,
      activeThreads,
      memory,
    },
    message,
    client,
    activeThreads,
    memory,
  };
}

test("exposes tool definitions for the Fluxer actions", () => {
  const names = TOOL_DEFINITIONS.map((tool) => tool.function.name);
  assert.deepEqual(names, [
    "react",
    "pin_message",
    "unpin_message",
    "search_messages",
    "start_thread",
    "remember_fact",
  ]);
  for (const tool of TOOL_DEFINITIONS) {
    assert.equal(tool.type, "function");
    assert.equal(tool.function.parameters.type, "object");
  }
});

test("react targets the replied message when present", async () => {
  let reacted = "";
  const target = {
    react: async (emoji: string) => {
      reacted = emoji;
    },
  };
  const { context } = fakeContext({ message: { referencedMessage: target } });
  const result = await executeToolCall(toolCall("react", { emoji: "🐱" }), context);
  assert.equal(reacted, "🐱");
  assert.match(result, /reacted/i);
});

test("pin and unpin require a replied-to message", async () => {
  const { context } = fakeContext();
  assert.match(await executeToolCall(toolCall("pin_message", {}), context), /replied|reply/i);
  assert.match(await executeToolCall(toolCall("unpin_message", {}), context), /replied|reply/i);
});

test("pin_message pins the replied message", async () => {
  let pinned = false;
  const target = {
    pin: async () => {
      pinned = true;
    },
  };
  const { context } = fakeContext({ message: { referencedMessage: target } });
  const result = await executeToolCall(toolCall("pin_message", {}), context);
  assert.equal(pinned, true);
  assert.match(result, /pinned/i);
});

test("search_messages returns snippets for the model", async () => {
  const { context } = createSearchContext();
  const result = await executeToolCall(toolCall("search_messages", { query: "cats" }), context);
  assert.match(result, /cats yesterday/);
});

function createSearchContext() {
  return fakeContext({
    client: {
      searchMessages: async () => ({
        messages: [{ content: "we talked about cats yesterday" }],
        total: 1,
      }),
    },
  });
}

test("start_thread creates a tracked thread", async () => {
  const { context, activeThreads } = fakeContext();
  const result = await executeToolCall(toolCall("start_thread", { name: "cat chat" }), context);
  assert.equal(activeThreads.has("t1"), true);
  assert.match(result, /<#t1>/);
});

test("remember_fact stores channel and user facts", async () => {
  const { context, memory } = fakeContext();
  await executeToolCall(toolCall("remember_fact", { text: "likes cats", scope: "channel" }), context);
  await executeToolCall(toolCall("remember_fact", { text: "is alex", scope: "user" }), context);
  assert.deepEqual(memory.channelFacts("c1"), ["likes cats"]);
  assert.deepEqual(memory.userFacts("u1"), ["is alex"]);
});

test("unknown tools and malformed arguments are reported safely", async () => {
  const { context } = fakeContext();
  assert.match(await executeToolCall(toolCall("nope", {}), context), /unknown/i);
  assert.match(
    await executeToolCall({ id: "x", type: "function", function: { name: "react", arguments: "{" } }, context),
    /arguments/i,
  );
});

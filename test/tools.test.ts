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
    channel: {
      id: "c1",
      name: "general",
      createdAt: new Date("2024-06-07T00:00:00.000Z"),
      isThread: () => false,
      isDM: () => false,
      isText: () => true,
    },
    referencedMessage: null,
    react: async () => undefined,
    startThread: async () => ({ id: "t1", toString: () => "<#t1>", send: async () => undefined }),
    ...overrides.message,
  };
  const client = {
    searchMessages: async () => ({ messages: [], total: 0 }),
    users: {
      fetchWithProfile: async (userId: string, options: unknown) => ({
        userId,
        options,
        user: {
          id: userId,
          username: "ada",
          globalName: null,
          bot: false,
          createdAt: new Date("2025-01-02T00:00:00.000Z"),
        },
        member: null,
        serverProfile: null,
        globalProfile: null,
      }),
    },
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
    "user_info",
    "server_info",
    "channel_info",
    "list_pins",
    "manage_thread",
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

test("user_info looks up the replied-to author by default", async () => {
  const calls: Array<{ userId: string; options: unknown }> = [];
  const { context } = fakeContext({
    message: {
      guildId: "g1",
      author: { id: "u1" },
      referencedMessage: { author: { id: "u2" } },
    },
    client: {
      users: {
        fetchWithProfile: async (userId: string, options: unknown) => {
          calls.push({ userId, options });
          return {
            user: {
              id: userId,
              username: "grace",
              globalName: "Grace",
              bot: false,
              createdAt: new Date("2025-01-02T00:00:00.000Z"),
            },
            member: null,
            serverProfile: null,
            globalProfile: null,
          };
        },
      },
    },
  });

  const result = await executeToolCall(toolCall("user_info", {}), context);

  assert.equal(calls[0]?.userId, "u2");
  assert.deepEqual(calls[0]?.options, { guildId: "g1" });
  assert.match(result, /grace/i);
});

test("user_info accepts an explicit id and defaults to the speaker", async () => {
  const ids: string[] = [];
  const { context } = fakeContext({
    client: {
      users: {
        fetchWithProfile: async (userId: string) => {
          ids.push(userId);
          return {
            user: {
              id: userId,
              username: userId,
              globalName: null,
              bot: false,
              createdAt: new Date("2025-01-02T00:00:00.000Z"),
            },
            member: null,
            serverProfile: null,
            globalProfile: null,
          };
        },
      },
    },
  });

  await executeToolCall(toolCall("user_info", { user_id: "u9" }), context);
  await executeToolCall(toolCall("user_info", {}), context);

  assert.deepEqual(ids, ["u9", "u1"]);
});

test("user_info turns API failures into a safe tool result", async () => {
  const { context } = fakeContext({
    client: {
      users: {
        fetchWithProfile: async () => {
          throw { statusCode: 403, message: "secret token detail" };
        },
      },
    },
  });

  const result = await executeToolCall(toolCall("user_info", {}), context);
  assert.match(result, /permission/i);
  assert.ok(!result.includes("secret token detail"));
});

function searchContext(
  calls: unknown[],
  message: Record<string, unknown> = {},
): ReturnType<typeof fakeContext> {
  return fakeContext({
    message,
    client: {
      searchMessages: async (options: unknown) => {
        calls.push(options);
        return { messages: [{ content: "found it" }], total: 1 };
      },
    },
  });
}

test("search_messages stays inside the current channel by default", async () => {
  const calls: unknown[] = [];
  const { context } = searchContext(calls);
  const result = await executeToolCall(toolCall("search_messages", { query: "cats" }), context);

  assert.deepEqual(calls[0], {
    content: "cats",
    hitsPerPage: 3,
    sortBy: "timestamp",
    sortOrder: "desc",
    channelIds: ["c1"],
  });
  assert.match(result, /found it/);
});

test("search_messages widens to the whole server only when asked", async () => {
  const calls: unknown[] = [];
  const { context } = searchContext(calls, { guildId: "g1" });
  await executeToolCall(toolCall("search_messages", { query: "cats", all_channels: true }), context);

  assert.deepEqual(calls[0], {
    content: "cats",
    hitsPerPage: 3,
    sortBy: "timestamp",
    sortOrder: "desc",
    contextGuildId: "g1",
  });
});

test("all_channels cannot widen a direct message beyond its channel", async () => {
  const calls: unknown[] = [];
  const { context } = searchContext(calls);
  await executeToolCall(toolCall("search_messages", { query: "cats", all_channels: true }), context);

  assert.deepEqual(calls[0], {
    content: "cats",
    hitsPerPage: 3,
    sortBy: "timestamp",
    sortOrder: "desc",
    channelIds: ["c1"],
  });
});

test("server_info describes the guild without private details", async () => {
  const { context } = fakeContext({
    message: {
      guildId: "g1",
      guild: {
        id: "g1",
        name: "cat server",
        createdAt: new Date("2024-05-06T00:00:00.000Z"),
        memberCount: 120,
        onlineCount: 14,
        features: ["COMMUNITY"],
        vanityURLCode: null,
      },
    },
  });

  const result = await executeToolCall(toolCall("server_info", {}), context);
  assert.match(result, /cat server/);
  assert.match(result, /members: 120 \(14 online\)/);
  assert.doesNotMatch(result, /owner/i);
});

test("server_info reports direct messages instead of inventing a guild", async () => {
  const { context } = fakeContext();
  const result = await executeToolCall(toolCall("server_info", {}), context);
  assert.match(result, /direct message|no server/i);
});

test("channel_info describes a text channel", async () => {
  const { context } = fakeContext({
    message: {
      channel: {
        id: "c1",
        name: "general",
        createdAt: new Date("2024-06-07T00:00:00.000Z"),
        topic: "talk about cats",
        rateLimitPerUser: 5,
        parentId: "cat",
        isThread: () => false,
        isDM: () => false,
        isText: () => true,
      },
    },
  });

  const result = await executeToolCall(toolCall("channel_info", {}), context);
  assert.match(result, /#general/);
  assert.match(result, /topic: talk about cats/);
  assert.match(result, /slowmode: 5s/);
});

test("list_pins formats pinned messages", async () => {
  const { context } = fakeContext({
    message: {
      channel: {
        id: "c1",
        name: "general",
        isThread: () => false,
        isDM: () => false,
        isText: () => true,
        fetchPinnedMessagesPage: async () => ({
          messages: [
            {
              content: "the cat picture thread",
              author: { username: "ada", globalName: "Ada" },
              createdAt: new Date("2025-01-02T00:00:00.000Z"),
              attachments: new Map(),
            },
          ],
          pinnedAt: [],
          hasMore: false,
        }),
      },
    },
  });

  const result = await executeToolCall(toolCall("list_pins", {}), context);
  assert.match(result, /pinned messages \(1\)/);
  assert.match(result, /the cat picture thread/);
});

test("manage_thread renames, closes and reopens the current thread", async () => {
  const events: string[] = [];
  const { context, activeThreads } = fakeContext({
    message: {
      channel: {
        id: "t1",
        isThread: () => true,
        edit: async (options: { name?: string }) => {
          events.push("rename:" + (options.name ?? ""));
        },
        setArchived: async (archived: boolean) => {
          events.push("archived:" + String(archived));
        },
      },
    },
  });
  activeThreads.add("t1");

  assert.match(
    await executeToolCall(toolCall("manage_thread", { action: "rename", name: "cat chat" }), context),
    /renamed/i,
  );
  assert.match(
    await executeToolCall(toolCall("manage_thread", { action: "close" }), context),
    /archived/i,
  );
  assert.equal(activeThreads.has("t1"), false);

  assert.match(
    await executeToolCall(toolCall("manage_thread", { action: "open" }), context),
    /reopened/i,
  );
  assert.equal(activeThreads.has("t1"), true);
  assert.deepEqual(events, ["rename:cat chat", "archived:true", "archived:false"]);
});

test("manage_thread refuses non-thread channels and invalid actions", async () => {
  const { context } = fakeContext();
  assert.match(await executeToolCall(toolCall("manage_thread", { action: "close" }), context), /not a thread/i);

  const { context: threadContext } = fakeContext({
    message: { channel: { id: "t1", isThread: () => true } },
  });
  assert.match(
    await executeToolCall(toolCall("manage_thread", { action: "explode" }), threadContext),
    /rename, close or open/i,
  );
});

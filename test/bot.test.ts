import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import { Events, type Client, type Message } from "@fluxerjs/core";
import { attachHandlers, handleMessage, type BotDeps } from "../src/bot.js";
import type { AppConfig } from "../src/config.js";
import type { ImageAttachment } from "../src/images.js";
import { RecentIdSet } from "../src/dedupe.js";
import { KeyedQueue } from "../src/keyed-queue.js";
import { createLogger } from "../src/logger.js";
import { ConversationMemory } from "../src/memory.js";
import type { ChatRequest, ChatResult } from "../src/openrouter.js";
import { RateLimiter } from "../src/rate-limit.js";

interface FakeMessageOptions {
  id?: string;
  content?: string;
  authorId?: string;
  authorName?: string;
  authorBot?: boolean;
  guildId?: string | null;
  channelId?: string;
  mentions?: Array<{ id: string; username?: string; globalName?: string | null }>;
  channelName?: string | null;
  guildName?: string | null;
  guildData?: Record<string, unknown>;
  memberNick?: string | null;
  referencedAuthorId?: string | null;
  referencedMessage?: unknown;
  webhookId?: string | null;
  attachmentCount?: number;
  attachments?: Array<{
    id?: string;
    filename?: string;
    contentType?: string | null;
    size?: number;
    url?: string | null;
    proxyUrl?: string | null;
    expired?: boolean;
  }>;
  react?: (emoji: string) => Promise<void>;
  startThread?: (options: { name: string }) => Promise<unknown>;
  channelOverrides?: Record<string, unknown>;
}

let messageIdCounter = 0;
function nextMessageId(): string {
  messageIdCounter += 1;
  return `m${messageIdCounter}`;
}

function createFakeMessage(options: FakeMessageOptions = {}) {
  const attachments = new Map(
    (options.attachments ?? []).map((attachment, index) => [
      attachment.id ?? `a${index}`,
      {
        id: attachment.id ?? `a${index}`,
        filename: attachment.filename ?? "file",
        contentType: attachment.contentType ?? null,
        size: attachment.size ?? 0,
        url: attachment.url ?? null,
        proxyUrl: attachment.proxyUrl ?? null,
        expired: attachment.expired ?? false,
      },
    ]),
  );
  for (let index = 0; index < (options.attachmentCount ?? 0); index += 1) {
    attachments.set(`generic-${index}`, {
      id: `generic-${index}`,
      filename: "notes.txt",
      contentType: "text/plain",
      size: 10,
      url: null,
      proxyUrl: null,
      expired: false,
    });
  }

  const sent: Array<{
    kind: "reply" | "send";
    content: string;
    allowedMentions?: unknown;
    files?: unknown;
    embeds?: unknown;
  }> = [];
  let typingCount = 0;

  const channel = {
    id: options.channelId ?? "c1",
    name: options.channelName ?? null,
    createdAt: new Date("2024-01-01T00:00:00.000Z"),
    isThread: () => false,
    isDM: () => false,
    isText: () => true,
    sendTyping: async () => {
      typingCount += 1;
    },
    send: async (payload: { content: string; allowedMentions?: unknown; files?: unknown }) => {
      sent.push({
        kind: "send",
        content: payload.content,
        allowedMentions: payload.allowedMentions,
        files: payload.files,
      });
      return {};
    },
    ...options.channelOverrides,
  };

  const message = {
    id: options.id ?? nextMessageId(),
    content: options.content ?? "hello",
    author: {
      id: options.authorId ?? "u1",
      bot: options.authorBot ?? false,
      username: options.authorName ?? "ada",
      globalName: null,
    },
    guildId: options.guildId === undefined ? null : options.guildId,
    guild: options.guildId
      ? {
          id: options.guildId,
          name: options.guildName ?? null,
          createdAt: new Date("2024-01-01T00:00:00.000Z"),
          memberCount: null,
          onlineCount: null,
          features: [],
          vanityURLCode: null,
          ...options.guildData,
        }
      : null,
    member: options.memberNick === undefined ? null : { nick: options.memberNick },
    channelId: options.channelId ?? "c1",
    mentions: options.mentions ?? [],
    referencedMessage:
      options.referencedMessage ??
      (options.referencedAuthorId ? { author: { id: options.referencedAuthorId } } : null),
    webhookId: options.webhookId ?? null,
    attachments,
    channel,
    react: options.react ?? (async () => undefined),
    startThread:
      options.startThread ??
      (async () => ({ id: "t1", toString: () => "<#t1>", send: async () => undefined })),
    reply: async (payload: {
      content: string;
      allowedMentions?: unknown;
      files?: unknown;
      embeds?: unknown;
    }) => {
      sent.push({
        kind: "reply",
        content: payload.content,
        allowedMentions: payload.allowedMentions,
        files: payload.files,
        embeds: payload.embeds,
      });
      return {};
    },
    send: async (payload: { content: string; allowedMentions?: unknown; files?: unknown }) => {
      sent.push({
        kind: "send",
        content: payload.content,
        allowedMentions: payload.allowedMentions,
        files: payload.files,
      });
      return {};
    },
  };

  return {
    message: message as unknown as Message,
    sent,
    typingCount: () => typingCount,
  };
}

function createDeps(
  overrides: {
    config?: Partial<AppConfig>;
    chat?: (request: ChatRequest) => Promise<ChatResult>;
    resolveImages?: BotDeps["resolveImages"];
    search?: (options: unknown) => Promise<unknown>;
    profile?: (userId: string) => Promise<unknown>;
    now?: () => number;
    random?: () => number;
  } = {},
) {
  const config: AppConfig = {
    fluxerBotToken: "token",
    fluxerInstanceOrigin: null,
    openrouterApiKey: "key",
    validateOpenRouterKey: true,
    openrouterServerTools: new Set(["web_search", "datetime"]),
    openrouterModels: [],
    openrouterProvider: null,
    openrouterServiceTier: null,
    openrouterTransforms: [],
    openrouterPromptCaching: false,
    openrouterParallelToolCalls: false,
    openrouterCategories: ["general-chat"],
    openrouterAppVisibility: null,
    openrouterValidateModel: false,
    openrouterReasoningMaxTokens: null,
    openrouterWebSearchEngine: null,
    openrouterWebSearchContextSize: null,
    openrouterWebFetchMaxContentTokens: null,
    openrouterDatetimeTimezone: null,
    openrouterWebSearchMaxResults: 5,
    openrouterWebSearchMaxUses: 2,
    openrouterMaxToolCalls: 3,
    openrouterModel: "deepseek/deepseek-v4.1-flash",
    openrouterBaseUrl: "https://openrouter.ai/api/v1",
    openrouterSiteUrl: null,
    openrouterSiteName: "vxAI",
    systemPrompt: "You are vxAI.",
    reasoningEffort: "low",
    maxTokens: 200,
    temperature: 0.9,
    requestTimeoutMs: 1000,
    maxRetries: 0,
    maxHistoryMessages: 10,
    historyMaxTokens: 6000,
    historyArchiveMaxMessages: 500,
    memorySummary: false,
    memorySummaryBatch: 10,
    memorySummaryMaxTokens: 300,
    memoryRetrievalLimit: 3,
    memoryMaxFacts: 20,
    userMemoryInGuilds: true,
    historyTtlMs: 0,
    maxChannels: 10,
    storePath: null,
    prefix: "!",
    botName: "vxai",
    respondToName: true,
    conversationWindowMs: 5000,
    conversationMaxFollowUps: 2,
    proactiveReplies: false,
    proactiveChance: 0.05,
    proactiveCooldownMs: 600_000,
    multiMessageReplies: true,
    maxReplyMessages: 3,
    multiMessageMinChars: 0,
    replyDelayMs: 0,
    respondToAll: false,
    respondToBridgedMessages: false,
    bridgeRespondToAll: false,
    bridgeWebhookIds: new Set(),
    allowedGuildIds: new Set(),
    allowedChannelIds: new Set(),
    rateLimitPerMinute: 8,
    maxInputChars: 1000,
    maxInputImages: 2,
    maxInputImageBytes: 10_000_000,
    visionModel: null,
    logLevel: "silent",
    botStatus: "online",
    botActivity: null,
    botLocale: null,
    turnTimeoutMs: 180_000,
    insultResponse: "off",
    ...overrides.config,
  };

  const calls: ChatRequest[] = [];
  const chat =
    overrides.chat ??
    (async (request: ChatRequest): Promise<ChatResult> => {
      calls.push(request);
      return { content: "Hi there!", model: "openrouter/free" };
    });

  const memory = new ConversationMemory({ path: null, maxMessages: config.maxHistoryMessages, ttlMs: 0, maxChannels: 10 });
  const logger = createLogger("silent");
  const searchCalls: unknown[] = [];
  const client = {
    user: { id: "bot1", username: "vxAI", bot: true },
    guilds: { size: 2 },
    uptime: 90_000,
    searchMessages: async (options: unknown) => {
      searchCalls.push(options);
      return overrides.search
        ? overrides.search(options)
        : { messages: [], total: 0, hitsPerPage: 3, page: 0 };
    },
    users: {
      fetchWithProfile: async (userId: string) =>
        overrides.profile
          ? overrides.profile(userId)
          : {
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
            },
    },
  } as unknown as Client;

  const deps: BotDeps = {
    config,
    client,
    memory,
    ai: { chat },
    logger,
    rateLimiter: new RateLimiter(config.rateLimitPerMinute),
    queue: new KeyedQueue(),
    activeThreads: new Set(),
    conversationWindows: new Map(),
    mutedChannels: new Set(),
    proactiveCooldowns: new Map(),
    seenMessages: new RecentIdSet(),
    now: overrides.now ?? (() => Date.now()),
    random: overrides.random ?? (() => 0.5),
    resolveImages:
      overrides.resolveImages ??
      (async (candidates, maxImages) =>
        candidates.slice(0, maxImages).map((candidate, index): ImageAttachment => {
          const extension = new URL(candidate.url).pathname.split(".").pop() || "png";
          const name = `image-${index + 1}.${extension}`;
          return { name, filename: name, data: new Uint8Array([1, 2, 3]) };
        })),
  };

  const wrappedDeps: BotDeps = {
    ...deps,
    ai: {
      chat: async (request) => {
        if (overrides.chat) calls.push(request);
        return chat(request);
      },
    },
  };

  return { deps: wrappedDeps, memory, calls, searchCalls };
}

test("ignores messages from bots and webhooks", async () => {
  const { deps, calls } = createDeps();
  const botMessage = createFakeMessage({ authorBot: true });
  await handleMessage(botMessage.message, deps);
  assert.equal(calls.length, 0);
  assert.equal(botMessage.sent.length, 0);

  const webhookMessage = createFakeMessage({ webhookId: "w1" });
  await handleMessage(webhookMessage.message, deps);
  assert.equal(calls.length, 0);
});

test("can reply to bridged webhook messages when enabled", async () => {
  const { deps, calls } = createDeps({ config: { respondToBridgedMessages: true } });
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    webhookId: "w1",
    authorBot: true,
    mentions: [],
    content: "<@bot1> hello from discord",
  });

  await handleMessage(message, deps);

  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.messages[1]?.content, "[ada]: hello from discord");
  assert.equal(sent[0]?.kind, "reply");
});

test("can answer every bridged message without a mention", async () => {
  const { deps, calls } = createDeps({
    config: { respondToBridgedMessages: true, bridgeRespondToAll: true },
  });
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    webhookId: "w1",
    authorBot: true,
    content: "hello from discord",
  });

  await handleMessage(message, deps);

  assert.equal(calls.length, 1);
  assert.equal(sent[0]?.kind, "reply");
});

test("only replies to allowlisted bridge webhooks", async () => {
  const { deps, calls } = createDeps({
    config: { respondToBridgedMessages: true, bridgeWebhookIds: new Set(["w2"]) },
  });

  const wrong = createFakeMessage({ guildId: "g1", webhookId: "w1", content: "<@bot1> hi" });
  await handleMessage(wrong.message, deps);
  assert.equal(calls.length, 0);

  const allowed = createFakeMessage({ guildId: "g1", webhookId: "w2", content: "<@bot1> hi" });
  await handleMessage(allowed.message, deps);
  assert.equal(calls.length, 1);
});

test("still ignores regular bot accounts when bridge support is enabled", async () => {
  const { deps, calls } = createDeps({ config: { respondToBridgedMessages: true } });
  const { message } = createFakeMessage({ guildId: "g1", authorBot: true, content: "<@bot1> hi" });
  await handleMessage(message, deps);
  assert.equal(calls.length, 0);
});

test("replies in DMs and remembers the turn", async () => {
  const { deps, memory, calls } = createDeps();
  const { message, sent, typingCount } = createFakeMessage({ content: "hello vxAI" });

  await handleMessage(message, deps);

  assert.equal(calls.length, 1);
  const system = calls[0]?.messages[0];
  assert.equal(system?.role, "system");
  assert.ok(String(system?.content).startsWith("You are vxAI."));
  assert.match(String(system?.content), /current capabilities/i);
  assert.deepEqual(calls[0]?.messages.slice(1), [{ role: "user", content: "[ada]: hello vxAI" }]);
  assert.equal(calls[0]?.sessionId, "c1");
  assert.deepEqual(calls[0]?.reasoning, { effort: "low", exclude: true });
  assert.deepEqual(calls[0]?.serverTools, {
    names: ["web_search", "datetime"],
    webSearch: { maxResults: 5, maxUses: 2 },
    maxToolCalls: 3,
  });
  assert.equal(sent[0]?.kind, "reply");
  assert.equal(sent[0]?.content, "Hi there!");
  assert.equal(sent[0]?.files, undefined);
  assert.deepEqual(sent[0]?.allowedMentions, { parse: [], repliedUser: false });
  assert.equal(typingCount(), 1);

  const history = memory.history("c1");
  assert.deepEqual(
    history.map((entry) => [entry.role, entry.content]),
    [
      ["user", "[ada]: hello vxAI"],
      ["assistant", "Hi there!"],
    ],
  );
});

test("ignores unmentioned guild messages but answers mentions and replies", async () => {
  const { deps, calls } = createDeps();
  const ignored = createFakeMessage({ guildId: "g1", content: "just chatting" });
  await handleMessage(ignored.message, deps);
  assert.equal(calls.length, 0);

  const mentioned = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> what's up?",
    mentions: [{ id: "bot1" }],
  });
  await handleMessage(mentioned.message, deps);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.messages[1]?.content, "[ada]: what's up?");

  const replied = createFakeMessage({
    guildId: "g1",
    content: "tell me more",
    referencedAuthorId: "bot1",
  });
  await handleMessage(replied.message, deps);
  assert.equal(calls.length, 2);
});

test("responds when addressed by name in plain text", async () => {
  const { deps, calls } = createDeps({ config: { conversationWindowMs: 0 } });
  const { message } = createFakeMessage({
    guildId: "g1",
    content: "hey vxai, you there?",
    mentions: [],
  });
  await handleMessage(message, deps);
  assert.equal(calls.length, 1);

  const accidental = createFakeMessage({ guildId: "g1", content: "vxai is a bot", mentions: [] });
  await handleMessage(accidental.message, deps);
  assert.equal(calls.length, 1);
});

test("continues a conversation for 5 seconds after a ping", async () => {
  let now = 1_000;
  const { deps, calls } = createDeps({ now: () => now });

  const ping = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> hey",
    mentions: [{ id: "bot1" }],
  });
  await handleMessage(ping.message, deps);
  assert.equal(calls.length, 1);

  now += 4_000;
  const followUp = createFakeMessage({ guildId: "g1", content: "what about cats?" });
  await handleMessage(followUp.message, deps);
  assert.equal(calls.length, 2);

  now += 5_001;
  const tooLate = createFakeMessage({ guildId: "g1", content: "still there?" });
  await handleMessage(tooLate.message, deps);
  assert.equal(calls.length, 2);
});

test("conversation windows are per user and refresh on follow-ups", async () => {
  let now = 1_000;
  const { deps, calls } = createDeps({ now: () => now });

  const ping = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> hey",
    mentions: [{ id: "bot1" }],
  });
  await handleMessage(ping.message, deps);

  now += 4_000;
  const followUp = createFakeMessage({ guildId: "g1", content: "first follow-up" });
  await handleMessage(followUp.message, deps);
  assert.equal(calls.length, 2);

  now += 4_000;
  const secondFollowUp = createFakeMessage({ guildId: "g1", content: "second follow-up" });
  await handleMessage(secondFollowUp.message, deps);
  assert.equal(calls.length, 3);

  const otherUser = createFakeMessage({ guildId: "g1", authorId: "u2", content: "hi bot" });
  await handleMessage(otherUser.message, deps);
  assert.equal(calls.length, 3);
});

test("shares a conversation window across bridged webhook messages", async () => {
  let now = 1_000;
  const { deps, calls } = createDeps({
    config: { respondToBridgedMessages: true },
    now: () => now,
  });

  const ping = createFakeMessage({
    guildId: "g1",
    webhookId: "w1",
    authorId: "discord-user-1",
    authorBot: true,
    content: "<@bot1> hey vxai",
    mentions: [],
  });
  await handleMessage(ping.message, deps);
  assert.equal(calls.length, 1);

  now += 4_000;
  const followUp = createFakeMessage({
    guildId: "g1",
    webhookId: "w1",
    authorId: "discord-user-2",
    authorBot: true,
    content: "what about cats?",
    mentions: [],
  });
  await handleMessage(followUp.message, deps);
  assert.equal(calls.length, 2);
});

test("!stop mutes the channel until the user pings again", async () => {
  let now = 1_000;
  const { deps, calls } = createDeps({ now: () => now });
  const ping = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> hey",
    mentions: [{ id: "bot1" }],
  });
  await handleMessage(ping.message, deps);
  assert.equal(calls.length, 1);

  const stop = createFakeMessage({ guildId: "g1", content: "!stop" });
  await handleMessage(stop.message, deps);
  assert.equal(stop.sent[0]?.content, "okay, stopping.");

  now += 1_000;
  const ignored = createFakeMessage({ guildId: "g1", content: "one more thing" });
  await handleMessage(ignored.message, deps);
  assert.equal(calls.length, 1);

  const pingAgain = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> back again",
    mentions: [{ id: "bot1" }],
  });
  await handleMessage(pingAgain.message, deps);
  assert.equal(calls.length, 2);
});

test("a natural stop phrase ends the window silently", async () => {
  let now = 1_000;
  const { deps, calls } = createDeps({ now: () => now });
  const ping = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> hey",
    mentions: [{ id: "bot1" }],
  });
  await handleMessage(ping.message, deps);

  now += 1_000;
  const stop = createFakeMessage({ guildId: "g1", content: "that's all" });
  await handleMessage(stop.message, deps);
  assert.equal(calls.length, 1);
  assert.equal(stop.sent.length, 0);

  now += 1_000;
  const ignored = createFakeMessage({ guildId: "g1", content: "follow-up" });
  await handleMessage(ignored.message, deps);
  assert.equal(calls.length, 1);
});

test("limits follow-ups per conversation window", async () => {
  let now = 1_000;
  const { deps, calls } = createDeps({
    config: { conversationMaxFollowUps: 1 },
    now: () => now,
  });
  const ping = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> hey",
    mentions: [{ id: "bot1" }],
  });
  await handleMessage(ping.message, deps);
  assert.equal(calls.length, 1);

  now += 1_000;
  const first = createFakeMessage({ guildId: "g1", content: "first follow-up" });
  await handleMessage(first.message, deps);
  assert.equal(calls.length, 2);

  now += 1_000;
  const second = createFakeMessage({ guildId: "g1", content: "second follow-up" });
  await handleMessage(second.message, deps);
  assert.equal(calls.length, 2);
});

test("stays silent on irrelevant ambient messages", async () => {
  const { deps, calls } = createDeps({
    config: { proactiveReplies: true, proactiveChance: 1, proactiveCooldownMs: 0 },
    random: () => 0,
    chat: async () => ({ content: "[silence]", model: "m" }),
  });
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "does anyone know a good pizza place around here?",
  });

  await handleMessage(message, deps);

  assert.equal(calls.length, 1);
  assert.equal(sent.length, 0);
});

test("can chime in when an ambient reply is relevant", async () => {
  const { deps, calls } = createDeps({
    config: { proactiveReplies: true, proactiveChance: 1, proactiveCooldownMs: 0 },
    random: () => 0,
    chat: async () => ({ content: "the place on fifth is pretty good", model: "m" }),
  });
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "does anyone know a good pizza place around here?",
  });

  await handleMessage(message, deps);

  assert.equal(calls.length, 1);
  assert.equal(sent[0]?.content, "the place on fifth is pretty good");
});

test("respects the ambient cooldown", async () => {
  let now = 1_000;
  const { deps, calls } = createDeps({
    config: { proactiveReplies: true, proactiveChance: 1, proactiveCooldownMs: 60_000 },
    random: () => 0,
    now: () => now,
    chat: async () => ({ content: "[silence]", model: "m" }),
  });
  const first = createFakeMessage({ guildId: "g1", content: "this is the first long message" });
  await handleMessage(first.message, deps);
  assert.equal(calls.length, 1);

  now += 1_000;
  const second = createFakeMessage({ guildId: "g1", content: "this is another long message" });
  await handleMessage(second.message, deps);
  assert.equal(calls.length, 1);
});

test("can disable the conversation window", async () => {
  let now = 1_000;
  const { deps, calls } = createDeps({ config: { conversationWindowMs: 0 }, now: () => now });
  const ping = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> hey",
    mentions: [{ id: "bot1" }],
  });
  await handleMessage(ping.message, deps);
  now += 1_000;
  const followUp = createFakeMessage({ guildId: "g1", content: "hello?" });
  await handleMessage(followUp.message, deps);
  assert.equal(calls.length, 1);
});

test("responds to all messages when configured", async () => {
  const { deps, calls } = createDeps({ config: { respondToAll: true } });
  const { message } = createFakeMessage({ guildId: "g1", content: "hello everyone" });
  await handleMessage(message, deps);
  assert.equal(calls.length, 1);
});

test("respects guild and channel allowlists", async () => {
  const { deps, calls } = createDeps({
    config: { allowedGuildIds: new Set(["g2"]) },
  });
  const blocked = createFakeMessage({ guildId: "g1", content: "hi", mentions: [{ id: "bot1" }] });
  await handleMessage(blocked.message, deps);
  assert.equal(calls.length, 0);

  const allowed = createFakeMessage({ guildId: "g2", content: "hi", mentions: [{ id: "bot1" }] });
  await handleMessage(allowed.message, deps);
  assert.equal(calls.length, 1);
});

test("handles help and reset commands without calling the AI", async () => {
  const { deps, memory, calls } = createDeps();
  memory.appendTurn("c1", "[ada]: old", "old reply");

  const help = createFakeMessage({ guildId: "g1", content: "!help" });
  await handleMessage(help.message, deps);
  assert.equal(calls.length, 0);
  const helpReply = help.sent[0]?.content ?? "";
  assert.match(helpReply, /vxai/);
  assert.match(helpReply, /!info/);
  assert.match(helpReply, /!thread/);
  assert.match(helpReply, /!search/);
  assert.match(helpReply, /ask me/i);
  assert.equal(helpReply, helpReply.toLowerCase());
  assert.doesNotMatch(helpReply, /\p{Extended_Pictographic}/u);

  const reset = createFakeMessage({ guildId: "g1", content: "!reset" });
  await handleMessage(reset.message, deps);
  assert.equal(calls.length, 0);
  assert.match(reset.sent[0]?.content ?? "", /cleared/i);
  assert.deepEqual(memory.history("c1"), []);
});

test("!thread starts a thread and links to it", async () => {
  const { deps } = createDeps();
  let options: { name: string } | null = null;
  const threadMessages: string[] = [];
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "!thread cat chat",
    startThread: async (threadOptions) => {
      options = threadOptions;
      return {
        id: "t1",
        toString: () => "<#t1>",
        send: async (payload: { content: string }) => {
          threadMessages.push(payload.content);
          return {};
        },
      };
    },
  });

  await handleMessage(message, deps);

  assert.deepEqual(options, { name: "cat chat" });
  assert.match(sent[0]?.content ?? "", /<#t1>/);
  assert.equal(threadMessages[0], "talk to me here.");
});

test("!help shows the configured thinking effort instead of hardcoded low", async () => {
  const { deps } = createDeps({ config: { reasoningEffort: "high" } });
  const { message, sent } = createFakeMessage({ content: "!help" });
  await handleMessage(message, deps);
  const text = sent[0]?.content ?? "";
  assert.match(text, /thinking: `high`/);
  assert.doesNotMatch(text, /thinking: `low`/);
});

test("responds to every message in a thread it started", async () => {
  const { deps, calls } = createDeps();
  const thread = createFakeMessage({
    guildId: "g1",
    content: "!thread cat chat",
    startThread: async () => ({
      id: "t1",
      toString: () => "<#t1>",
      send: async () => undefined,
    }),
  });
  await handleMessage(thread.message, deps);

  const followUp = createFakeMessage({ guildId: "g1", channelId: "t1", content: "hello in the thread" });
  await handleMessage(followUp.message, deps);

  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.messages[1]?.content, "[ada]: hello in the thread");
});

test("!pin and !unpin act on the replied message", async () => {
  const { deps } = createDeps();
  let pinned = false;
  let unpinned = false;
  const target = {
    author: { id: "u2" },
    pin: async () => {
      pinned = true;
    },
    unpin: async () => {
      unpinned = true;
    },
  };

  const pin = createFakeMessage({ guildId: "g1", content: "!pin", referencedMessage: target });
  await handleMessage(pin.message, deps);
  assert.equal(pinned, true);
  assert.equal(pin.sent[0]?.content, "pinned.");

  const unpin = createFakeMessage({ guildId: "g1", content: "!unpin", referencedMessage: target });
  await handleMessage(unpin.message, deps);
  assert.equal(unpinned, true);
  assert.equal(unpin.sent[0]?.content, "unpinned.");
});

test("!pin asks for a reply when there is no target", async () => {
  const { deps } = createDeps();
  const { message, sent } = createFakeMessage({ guildId: "g1", content: "!pin" });
  await handleMessage(message, deps);
  assert.match(sent[0]?.content ?? "", /reply to a message/i);
});

test("!react uses the replied message", async () => {
  const { deps } = createDeps();
  let reacted = "";
  const target = {
    author: { id: "u2" },
    react: async (emoji: string) => {
      reacted = emoji;
    },
  };
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "!react 🐱",
    referencedMessage: target,
  });

  await handleMessage(message, deps);

  assert.equal(reacted, "🐱");
  assert.equal(sent[0]?.content, "reacted.");
});

test("!info replies with a Fluxer embed", async () => {
  const { deps } = createDeps();
  const { message, sent } = createFakeMessage({ guildId: "g1", content: "!info" });

  await handleMessage(message, deps);

  const embeds = sent[0]?.embeds as Array<{ data?: { title?: string; description?: string } }> | undefined;
  assert.ok(embeds?.[0]);
  assert.equal(embeds[0]?.data?.title, "vxai");
  assert.match(embeds[0]?.data?.description ?? "", /reliable/i);
});

test("!search uses the Fluxer search API and renders matches", async () => {
  const { deps, searchCalls } = createDeps({
    search: async () => ({
      messages: [{ content: "we talked about cats yesterday" }],
      channels: [],
      total: 1,
      hitsPerPage: 3,
      page: 0,
    }),
  });
  const { message, sent } = createFakeMessage({ guildId: "g1", content: "!search cats" });

  await handleMessage(message, deps);

  assert.equal(searchCalls.length, 1);
  assert.deepEqual(searchCalls[0], {
    content: "cats",
    channelIds: ["c1"],
    hitsPerPage: 3,
    sortBy: "timestamp",
    sortOrder: "desc",
  });
  assert.match(sent[0]?.content ?? "", /cats yesterday/);
});

test("!search explains when the index is not ready", async () => {
  const { deps } = createDeps({ search: async () => ({ indexing: true }) });
  const { message, sent } = createFakeMessage({ guildId: "g1", content: "!search cats" });
  await handleMessage(message, deps);
  assert.match(sent[0]?.content ?? "", /indexing/i);
});

test("lets the model execute Fluxer tools and then answer", async () => {
  let reacted = "";
  const target = {
    author: { id: "u2" },
    react: async (emoji: string) => {
      reacted = emoji;
    },
  };
  let call = 0;
  const { deps, calls } = createDeps({
    chat: async () => {
      call += 1;
      if (call === 1) {
        return {
          content: "",
          model: "m",
          finishReason: "tool_calls",
          toolCalls: [
            {
              id: "call_1",
              type: "function",
              function: { name: "react", arguments: '{"emoji":"🐱"}' },
            },
          ],
        };
      }
      return { content: "done", model: "m" };
    },
  });
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> react to this with a cat",
    mentions: [{ id: "bot1" }],
    referencedMessage: target,
  });

  await handleMessage(message, deps);

  assert.equal(reacted, "🐱");
  assert.equal(calls.length, 2);
  assert.equal(sent[0]?.content, "done");
  const second = calls[1]?.messages;
  assert.ok(second?.some((entry) => entry.role === "assistant" && entry.tool_calls?.length === 1));
  assert.ok(second?.some((entry) => entry.role === "tool" && entry.tool_call_id === "call_1"));
});

test("trims old history to the token budget", async () => {
  const { deps, memory, calls } = createDeps({ config: { historyMaxTokens: 20 } });
  memory.appendTurn("c1", `[ada]: ${'old '.repeat(100)}`, `reply ${'old '.repeat(100)}`);
  const { message } = createFakeMessage({ content: "new question" });

  await handleMessage(message, deps);

  assert.equal(calls[0]?.messages.length, 2);
  assert.equal(calls[0]?.messages[1]?.content, "[ada]: new question");
});

test("does not send stale capability denials from memory", async () => {
  const { deps, memory, calls } = createDeps();
  memory.appendTurn("c1", "[ada]: can you see images?", "i can't view images or send them.");
  const { message } = createFakeMessage({ content: "can you now?" });

  await handleMessage(message, deps);

  const content = calls[0]?.messages.map((entry) => String(entry.content ?? "")).join("\n") ?? "";
  assert.doesNotMatch(content, /can't view images/i);
  assert.match(content, /current capabilities/i);
});

test("splits an AI reply into separate chat messages", async () => {
  const { deps } = createDeps({
    chat: async () => ({ content: "first thought\n\nsecond thought", model: "m" }),
  });
  const { message, sent } = createFakeMessage({ content: "hi" });

  await handleMessage(message, deps);

  assert.deepEqual(
    sent.map((entry) => entry.content),
    ["first thought", "second thought"],
  );
});

test("keeps a single AI paragraph in one message when multi-message is off", async () => {
  const { deps } = createDeps({
    config: { multiMessageReplies: false },
    chat: async () => ({ content: "first\n\nsecond", model: "m" }),
  });
  const { message, sent } = createFakeMessage({ content: "hi" });

  await handleMessage(message, deps);

  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.content, "first\n\nsecond");
});

test("!remember stores channel and user facts", async () => {
  const { deps, memory } = createDeps();
  const channel = createFakeMessage({ content: "!remember my name is alex" });
  await handleMessage(channel.message, deps);
  assert.deepEqual(memory.channelFacts("c1"), ["my name is alex"]);

  const user = createFakeMessage({ content: "!remember me likes tea" });
  await handleMessage(user.message, deps);
  assert.deepEqual(memory.userFacts("u1"), ["likes tea"]);
});

test("!memory reports memory and context stats", async () => {
  const { deps, memory } = createDeps();
  memory.addChannelFact("c1", "likes cats");
  const { message, sent } = createFakeMessage({ content: "!memory" });
  await handleMessage(message, deps);
  const text = sent[0]?.content ?? "";
  assert.match(text, /channel facts: 1/);
  assert.match(text, /active messages/i);
});

test("updates a rolling summary for archived messages", async () => {
  let call = 0;
  const { deps, memory, calls } = createDeps({
    config: { memorySummary: true, memorySummaryBatch: 2, maxHistoryMessages: 1 },
    chat: async () => {
      call += 1;
      return call === 1
        ? { content: "summary text", model: "m" }
        : { content: "reply", model: "m" };
    },
  });
  memory.appendTurn("c1", "[ada]: old one", "old reply one");
  memory.appendTurn("c1", "[ada]: old two", "old reply two");

  const { message } = createFakeMessage({ content: "new question" });
  await handleMessage(message, deps);

  assert.equal(memory.summary("c1"), "summary text");
  assert.equal(calls.length, 2);
  assert.match(String(calls[1]?.messages[0]?.content), /conversation summary so far/);
});

test("canned replies are lowercase and emoji-free", async () => {
  const { deps } = createDeps();
  const ping = createFakeMessage({ content: "!ping" });
  await handleMessage(ping.message, deps);
  assert.equal(ping.sent[0]?.content, "pong!");

  const rateLimited = createDeps({ config: { rateLimitPerMinute: 1 } });
  const first = createFakeMessage({ id: "m1", content: "one" });
  await handleMessage(first.message, rateLimited.deps);
  const second = createFakeMessage({ id: "m2", content: "two" });
  await handleMessage(second.message, rateLimited.deps);
  const rateReply = second.sent[0]?.content ?? "";
  assert.equal(rateReply, rateReply.toLowerCase());
  assert.doesNotMatch(rateReply, /\p{Extended_Pictographic}/u);
});

test("unknown commands fall through to chat in DMs", async () => {
  const { deps, calls } = createDeps();
  const { message } = createFakeMessage({ content: "!hello there" });
  await handleMessage(message, deps);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.messages[1]?.content, "[ada]: !hello there");
});

test("replies with a fallback when OpenRouter fails and keeps history clean", async () => {
  const { deps, memory } = createDeps({
    chat: async () => {
      throw new Error("boom");
    },
  });
  const { message, sent } = createFakeMessage({ content: "hi" });
  await handleMessage(message, deps);
  assert.match(sent[0]?.content ?? "", /trouble thinking/i);
  assert.deepEqual(memory.history("c1"), []);
});

test("rate limits users", async () => {
  const { deps, calls } = createDeps({ config: { rateLimitPerMinute: 1 } });

  const first = createFakeMessage({ id: "m1", content: "one" });
  await handleMessage(first.message, deps);
  assert.equal(calls.length, 1);

  const second = createFakeMessage({ id: "m2", content: "two" });
  await handleMessage(second.message, deps);
  assert.equal(calls.length, 1);
  assert.match(second.sent[0]?.content ?? "", /slow down/i);
});

test("can disable reasoning when OPENROUTER_REASONING_EFFORT is off", async () => {
  const { deps, calls } = createDeps({ config: { reasoningEffort: null } });
  const { message } = createFakeMessage({ content: "hi" });
  await handleMessage(message, deps);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.reasoning, null);
});

test("attaches a direct image URL from the model and strips the marker", async () => {
  const { deps } = createDeps({
    chat: async () => ({
      content: "found a kitty\nimage: https://cdn.example.com/kitty.png\nhope you like it",
      model: "deepseek/deepseek-v4.1-flash",
    }),
  });
  const { message, sent } = createFakeMessage({ content: "send me a kitty" });

  await handleMessage(message, deps);

  assert.equal(sent[0]?.content, "found a kitty\nhope you like it");
  const files = sent[0]?.files as ImageAttachment[] | undefined;
  assert.equal(files?.[0]?.name, "image-1.png");
  assert.equal(files?.[0]?.data.byteLength, 3);
});

test("uses a short caption when the model only sends an image", async () => {
  const { deps } = createDeps({
    chat: async () => ({ content: "image: https://cdn.example.com/kitty.jpg", model: "m" }),
  });
  const { message, sent } = createFakeMessage({ content: "kitty please" });

  await handleMessage(message, deps);

  assert.equal(sent[0]?.content, "here you go");
  const files = sent[0]?.files as ImageAttachment[] | undefined;
  assert.equal(files?.[0]?.name, "image-1.jpg");
  assert.equal(files?.[0]?.data.byteLength, 3);
});

test("does not attach unsafe or non-image URLs", async () => {
  const { deps } = createDeps({
    chat: async () => ({ content: "image: https://127.0.0.1/private.png", model: "m" }),
  });
  const { message, sent } = createFakeMessage({ content: "send me that" });

  await handleMessage(message, deps);

  assert.equal(sent[0]?.files, undefined);
  assert.match(sent[0]?.content ?? "", /127\.0\.0\.1/);
});

test("resolves a page URL from the model into an attached image", async () => {
  const { deps } = createDeps({
    chat: async () => ({ content: "here is a cat page\nimage: https://example.com/cats", model: "m" }),
    resolveImages: async () => [
      { name: "image-1.jpg", filename: "image-1.jpg", data: new Uint8Array([1, 2, 3]) },
    ],
  });
  const { message, sent } = createFakeMessage({ content: "find me a kitty" });

  await handleMessage(message, deps);

  assert.equal(sent[0]?.content, "here is a cat page");
  const files = sent[0]?.files as ImageAttachment[] | undefined;
  assert.equal(files?.[0]?.name, "image-1.jpg");
  assert.equal(files?.[0]?.data.byteLength, 3);
});

test("falls back to the link when page image resolution fails", async () => {
  const { deps } = createDeps({
    chat: async () => ({ content: "image: https://example.com/cats", model: "m" }),
    resolveImages: async () => [],
  });
  const { message, sent } = createFakeMessage({ content: "find me a kitty" });

  await handleMessage(message, deps);

  assert.equal(sent[0]?.content, "https://example.com/cats");
  assert.equal(sent[0]?.files, undefined);
});

test("can disable server tools with an empty config", async () => {
  const { deps, calls } = createDeps({ config: { openrouterServerTools: new Set() } });
  const { message } = createFakeMessage({ content: "hi" });
  await handleMessage(message, deps);
  assert.deepEqual(calls[0]?.serverTools?.names, []);
});

test("explains that it can only view image attachments", async () => {
  const { deps, calls } = createDeps();
  const { message, sent } = createFakeMessage({ content: "", attachmentCount: 1 });
  await handleMessage(message, deps);
  assert.equal(calls.length, 0);
  assert.match(sent[0]?.content ?? "", /image/i);
});

test("sends attached images to the vision model", async () => {
  const { deps, calls } = createDeps();
  const { message } = createFakeMessage({
    content: "what is this?",
    attachments: [
      {
        filename: "cat.png",
        contentType: "image/png",
        size: 1234,
        url: "https://cdn.example.com/cat.png",
      },
    ],
  });

  await handleMessage(message, deps);

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0]?.messages[1]?.content, [
    { type: "text", text: "[ada]: what is this?" },
    { type: "image_url", image_url: { url: "https://cdn.example.com/cat.png" } },
  ]);
});

test("uses the configured vision model for image requests", async () => {
  const { deps, calls } = createDeps({ config: { visionModel: "vision/model" } });
  const { message } = createFakeMessage({
    content: "read this",
    attachments: [
      { filename: "note.jpg", contentType: "image/jpeg", url: "https://cdn.example.com/note.jpg", size: 100 },
    ],
  });

  await handleMessage(message, deps);

  assert.equal(calls[0]?.model, "vision/model");
});

test("answers image-only messages by describing the image", async () => {
  const { deps, calls } = createDeps();
  const { message } = createFakeMessage({
    content: "",
    attachments: [
      { filename: "cat.png", contentType: "image/png", url: "https://cdn.example.com/cat.png", size: 100 },
    ],
  });

  await handleMessage(message, deps);

  assert.equal(calls.length, 1);
  assert.match(String((calls[0]?.messages[1]?.content as Array<{ text?: string }>)[0]?.text), /\(sent an image\)/i);
});

test("includes the replied-to message so references resolve", async () => {
  const { deps, calls } = createDeps();
  const { message } = createFakeMessage({
    guildId: "g1",
    content: "yeah that one",
    referencedMessage: {
      author: { id: "bot1", username: "vxAI", globalName: null },
      content: "which do you prefer, tea or coffee?",
      mentions: [],
    },
  });

  await handleMessage(message, deps);

  const content = String(calls[0]?.messages[1]?.content);
  assert.match(content, /\[vxAI said, in the message being replied to\]: which do you prefer, tea or coffee\?/);
  assert.match(content, /\[ada\]: yeah that one/);
});

test("clips a very long replied-to message", async () => {
  const { deps, calls } = createDeps();
  const { message } = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> reply",
    mentions: [{ id: "bot1" }],
    referencedMessage: {
      author: { id: "u2", username: "bob", globalName: null },
      content: "x".repeat(900),
      mentions: [],
    },
  });

  await handleMessage(message, deps);

  const content = String(calls[0]?.messages[1]?.content);
  assert.ok(content.includes("…"));
  assert.ok(content.length < 600);
});

test("resolves pings to names and lists who was named", async () => {
  const { deps, calls } = createDeps();
  const { message } = createFakeMessage({
    guildId: "g1",
    content: "<@bot1> <@u2> look at this",
    mentions: [{ id: "bot1" }, { id: "u2", username: "bob", globalName: "Bob" }],
  });

  await handleMessage(message, deps);

  assert.equal(calls[0]?.messages[1]?.content, "[ada]: @Bob look at this");
  const system = String(calls[0]?.messages[0]?.content);
  assert.match(system, /people named in the current message: Bob \(id u2\)/);
  assert.doesNotMatch(system, /vxAI \(id bot1\)/);
});

test("keeps other people's turns out of the prompt", async () => {
  const { deps, memory, calls } = createDeps();
  memory.appendTurn("c1", "[bob]: my unrelated hobby is trains", "nice, bob", "u2");
  memory.appendTurn("c1", "[ada]: i asked about my sourdough", "sourdough is great", "u1");

  const { message } = createFakeMessage({ content: "what did i ask about?" });
  await handleMessage(message, deps);

  const contents = (calls[0]?.messages ?? []).map((entry) => String(entry.content));
  assert.ok(contents.some((content) => content.includes("my sourdough")));
  assert.ok(!contents.some((content) => content.includes("unrelated hobby")));
});

test("marks stale history with its age", async () => {
  const { deps, memory, calls } = createDeps();
  const now = Date.now();
  memory.add("c1", { role: "user", content: "[ada]: a while back", ts: now - 3 * 3_600_000, authorId: "u1" });
  memory.add("c1", { role: "assistant", content: "noted", ts: now - 3 * 3_600_000, authorId: null });

  const { message } = createFakeMessage({ content: "and now?" });
  await handleMessage(message, deps);

  assert.equal(calls[0]?.messages[1]?.content, "(3h ago) [ada]: a while back");
});

test("tells the model where it is", async () => {
  const { deps, calls } = createDeps();
  const { message } = createFakeMessage({
    guildId: "g1",
    guildName: "vx hq",
    channelName: "general",
    content: "<@bot1> hi",
    mentions: [{ id: "bot1" }],
  });

  await handleMessage(message, deps);

  const system = String(calls[0]?.messages[0]?.content);
  assert.match(system, /situation:/);
  assert.match(system, /this is #general in the server vx hq\./);
  assert.match(system, /current time: \d{4}-\d{2}-\d{2}T/);
});

test("uses the server nickname as the speaker label", async () => {
  const { deps, calls } = createDeps();
  const { message } = createFakeMessage({ content: "hello", memberNick: "ada_lovelace" });

  await handleMessage(message, deps);

  assert.equal(calls[0]?.messages[1]?.content, "[ada_lovelace]: hello");
});

test("keeps every speaker's turns in a respond-to-all channel", async () => {
  const { deps, memory, calls } = createDeps({ config: { respondToAll: true } });
  memory.appendTurn("c1", "[bob]: the group decision was pizza", "pizza it is", "u2");

  const { message } = createFakeMessage({ guildId: "g1", content: "what did we decide?" });
  await handleMessage(message, deps);

  const contents = (calls[0]?.messages ?? []).map((entry) => String(entry.content));
  assert.ok(contents.some((content) => content.includes("pizza")));
});

test("answers a replayed message id only once", async () => {
  const { deps, calls } = createDeps();
  const first = createFakeMessage({ id: "replayed", content: "hello" });
  const second = createFakeMessage({ id: "replayed", content: "hello again" });

  await handleMessage(first.message, deps);
  await handleMessage(second.message, deps);

  assert.equal(calls.length, 1);
  assert.equal(second.sent.length, 0);
});

test("aborts a turn that exceeds the timeout and replies once", async () => {
  const { deps, calls } = createDeps({
    config: { turnTimeoutMs: 25 },
    chat: () => new Promise<ChatResult>(() => undefined),
  });
  const { message, sent } = createFakeMessage({ content: "hello" });

  await handleMessage(message, deps);

  assert.equal(calls.length, 1);
  assert.ok(calls[0]?.signal instanceof AbortSignal);
  assert.equal(sent.length, 1);
  assert.match(sent[0]?.content ?? "", /taking longer/);
});

test("!whois shows a mentioned person's public profile", async () => {
  const { deps } = createDeps({
    profile: async (userId) => ({
      user: {
        id: userId,
        username: "grace",
        globalName: "Grace",
        bot: false,
        createdAt: new Date("2025-03-04T00:00:00.000Z"),
      },
      member: {
        displayName: "grace",
        joinedAt: new Date("2025-04-05T00:00:00.000Z"),
        roles: { cache: new Map([["r1", { name: "regulars" }]]) },
      },
      serverProfile: { userProfile: { bio: "writes compilers" } },
      globalProfile: null,
    }),
  });
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "!whois",
    mentions: [{ id: "u2", username: "grace" }],
  });

  await handleMessage(message, deps);

  const reply = sent[0]?.content ?? "";
  assert.match(reply, /grace/);
  assert.match(reply, /roles: regulars/);
  assert.match(reply, /bio: writes compilers/);
});

test("!whois reports failures without echoing the server message", async () => {
  const { deps } = createDeps({
    profile: async () => {
      throw { statusCode: 403, message: "secret internal detail" };
    },
  });
  const { message, sent } = createFakeMessage({ guildId: "g1", content: "!whois" });

  await handleMessage(message, deps);

  const reply = sent[0]?.content ?? "";
  assert.match(reply, /permission/);
  assert.ok(!reply.includes("secret internal detail"));
});

test("!thread tracks the new thread as a channel-wide conversation", async () => {
  const { deps } = createDeps();
  const { message } = createFakeMessage({ guildId: "g1", content: "!thread cat chat" });

  await handleMessage(message, deps);

  assert.equal(deps.activeThreads.has("t1"), true);
});

test("!stop untracks and archives a thread", async () => {
  const archived: boolean[] = [];
  const { deps } = createDeps();
  deps.activeThreads.add("c1");
  const { message } = createFakeMessage({
    guildId: "g1",
    content: "!stop",
    channelOverrides: {
      isThread: () => true,
      setArchived: async (value: boolean) => {
        archived.push(value);
      },
    },
  });

  await handleMessage(message, deps);

  assert.deepEqual(archived, [true]);
  assert.equal(deps.activeThreads.has("c1"), false);
});

test("archived and deleted threads stop being answered", () => {
  const { deps } = createDeps();
  const emitter = new EventEmitter();
  deps.client = Object.assign(emitter, {
    user: { id: "bot1", username: "vxAI", bot: true },
    guilds: { size: 2 },
  }) as unknown as Client;

  attachHandlers(deps);
  deps.activeThreads.add("t1");
  emitter.emit(Events.ThreadUpdate, null, { id: "t1", archived: true });
  assert.equal(deps.activeThreads.has("t1"), false);

  deps.activeThreads.add("t2");
  emitter.emit(Events.ThreadDelete, { id: "t2" });
  assert.equal(deps.activeThreads.has("t2"), false);
});

test("!server shows public server metadata", async () => {
  const { deps } = createDeps();
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "!server",
    guildName: "cat server",
    guildData: { memberCount: 120, onlineCount: 14, features: ["COMMUNITY"] },
  });

  await handleMessage(message, deps);

  const reply = sent[0]?.content ?? "";
  assert.match(reply, /cat server/);
  assert.match(reply, /members: 120 \(14 online\)/);
  assert.match(reply, /features: COMMUNITY/);
});

test("!server explains that direct messages have no server", async () => {
  const { deps } = createDeps();
  const { message, sent } = createFakeMessage({ content: "!server" });

  await handleMessage(message, deps);

  assert.match(sent[0]?.content ?? "", /direct message|no server|dm/i);
});

test("!channel shows the topic and slowmode", async () => {
  const { deps } = createDeps();
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "!channel",
    channelName: "general",
    channelOverrides: { topic: "talk about cats", rateLimitPerUser: 5, parentId: "cat" },
  });

  await handleMessage(message, deps);

  const reply = sent[0]?.content ?? "";
  assert.match(reply, /#general/);
  assert.match(reply, /topic: talk about cats/);
  assert.match(reply, /slowmode: 5s/);
});

test("!pins lists pinned messages without mentioning anyone", async () => {
  const { deps } = createDeps();
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "!pins",
    channelOverrides: {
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
  });

  await handleMessage(message, deps);

  const reply = sent[0]?.content ?? "";
  assert.match(reply, /pinned messages \(1\)/);
  assert.match(reply, /\*\*Ada\*\* \(2025-01-02\): the cat picture thread/);
  assert.deepEqual(sent[0]?.allowedMentions, { parse: [], repliedUser: false });
});

test("!thread close archives and untracks the current thread", async () => {
  const archived: boolean[] = [];
  const { deps } = createDeps();
  deps.activeThreads.add("c1");
  const { message } = createFakeMessage({
    guildId: "g1",
    content: "!thread close",
    channelOverrides: {
      isThread: () => true,
      isText: () => false,
      setArchived: async (value: boolean) => {
        archived.push(value);
      },
    },
  });

  await handleMessage(message, deps);

  assert.deepEqual(archived, [true]);
  assert.equal(deps.activeThreads.has("c1"), false);
});

test("!thread rename edits the current thread", async () => {
  const names: string[] = [];
  const { deps } = createDeps();
  deps.activeThreads.add("c1");
  const { message, sent } = createFakeMessage({
    guildId: "g1",
    content: "!thread rename Cat Chat",
    channelOverrides: {
      isThread: () => true,
      isText: () => false,
      edit: async (options: { name?: string }) => {
        names.push(options.name ?? "");
      },
    },
  });

  await handleMessage(message, deps);

  assert.deepEqual(names, ["Cat Chat"]);
  assert.match(sent[0]?.content ?? "", /renamed this thread to Cat Chat/);
});

test("thread management subcommands require an actual thread", async () => {
  const { deps } = createDeps();
  const { message, sent } = createFakeMessage({ guildId: "g1", content: "!thread close" });

  await handleMessage(message, deps);

  assert.match(sent[0]?.content ?? "", /not in a thread/i);
});

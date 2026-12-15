import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SYSTEM_PROMPT, loadConfig } from "../src/config.js";

const baseEnv: NodeJS.ProcessEnv = {
  FLUXER_BOT_TOKEN: "app.secret-token",
  OPENROUTER_API_KEY: "sk-or-v1-secret",
};

test("loads required values and sensible defaults", () => {
  const config = loadConfig(baseEnv);
  assert.equal(config.fluxerBotToken, "app.secret-token");
  assert.equal(config.openrouterApiKey, "sk-or-v1-secret");
  assert.equal(config.openrouterModel, "deepseek/deepseek-v4.1-flash");
  assert.equal(config.openrouterBaseUrl, "https://openrouter.ai/api/v1");
  assert.equal(config.openrouterSiteName, "vxAI");
  assert.equal(config.systemPrompt, DEFAULT_SYSTEM_PROMPT);
  assert.equal(config.reasoningEffort, "low");
  assert.equal(config.validateOpenRouterKey, true);
  assert.deepEqual([...config.openrouterServerTools], ["web_search", "datetime"]);
  assert.deepEqual(config.openrouterModels, []);
  assert.equal(config.openrouterProvider, null);
  assert.equal(config.openrouterServiceTier, null);
  assert.deepEqual(config.openrouterTransforms, []);
  assert.equal(config.openrouterPromptCaching, false);
  assert.equal(config.openrouterParallelToolCalls, false);
  assert.deepEqual(config.openrouterCategories, ["general-chat"]);
  assert.equal(config.openrouterAppVisibility, null);
  assert.equal(config.openrouterValidateModel, true);
  assert.equal(config.openrouterReasoningMaxTokens, null);
  assert.equal(config.openrouterWebSearchEngine, null);
  assert.equal(config.openrouterWebSearchContextSize, null);
  assert.equal(config.openrouterWebFetchMaxContentTokens, null);
  assert.equal(config.openrouterDatetimeTimezone, null);
  assert.equal(config.openrouterWebSearchMaxResults, 5);
  assert.equal(config.openrouterWebSearchMaxUses, 2);
  assert.equal(config.openrouterMaxToolCalls, 3);
  assert.equal(config.maxTokens, 600);
  assert.equal(config.temperature, 0.9);
  assert.equal(config.maxHistoryMessages, 24);
  assert.equal(config.historyMaxTokens, 6000);
  assert.equal(config.historyArchiveMaxMessages, 500);
  assert.equal(config.memorySummary, true);
  assert.equal(config.memorySummaryBatch, 10);
  assert.equal(config.memorySummaryMaxTokens, 300);
  assert.equal(config.memoryRetrievalLimit, 3);
  assert.equal(config.memoryMaxFacts, 20);
  assert.equal(config.userMemoryInGuilds, true);
  assert.equal(config.storePath, "data/memory.json");
  assert.equal(config.prefix, "!");
  assert.equal(config.botName, "vxai");
  assert.equal(config.respondToName, true);
  assert.equal(config.conversationWindowMs, 5000);
  assert.equal(config.conversationMaxFollowUps, 2);
  assert.equal(config.proactiveReplies, false);
  assert.equal(config.proactiveChance, 0.05);
  assert.equal(config.proactiveCooldownMs, 600_000);
  assert.equal(config.multiMessageReplies, true);
  assert.equal(config.maxReplyMessages, 3);
  assert.equal(config.multiMessageMinChars, 240);
  assert.equal(config.replyDelayMs, 700);
  assert.equal(config.respondToAll, false);
  assert.equal(config.respondToBridgedMessages, false);
  assert.equal(config.bridgeRespondToAll, false);
  assert.deepEqual([...config.bridgeWebhookIds], []);
  assert.equal(config.rateLimitPerMinute, 8);
  assert.equal(config.logLevel, "info");
  assert.equal(config.botStatus, "online");
  assert.equal(config.botActivity, null);
  assert.equal(config.botLocale, null);
  assert.equal(config.turnTimeoutMs, 180_000);
  assert.equal(config.insultResponse, "sassy");
  assert.equal(config.maxInputImages, 2);
  assert.equal(config.maxInputImageBytes, 10_000_000);
  assert.equal(config.visionModel, null);
  assert.equal(config.fluxerInstanceOrigin, null);
});

test("parses overrides, lists, booleans and disabled persistence", () => {
  const config = loadConfig({
    ...baseEnv,
    OPENROUTER_MODEL: "anthropic/claude-3.5-sonnet",
    OPENROUTER_BASE_URL: "https://proxy.example.com/v1/",
    OPENROUTER_SITE_URL: "https://example.com",
    OPENROUTER_SITE_NAME: "My Companion",
    SYSTEM_PROMPT: "Be brief.",
    OPENROUTER_MAX_TOKENS: "1024",
    OPENROUTER_TEMPERATURE: "0.25",
    OPENROUTER_MODEL_FALLBACKS: "a/b, c/d, a/b",
    OPENROUTER_PROVIDER_JSON: JSON.stringify({
      order: ["anthropic", "openai"],
      only: ["anthropic"],
      ignore: ["openai"],
      allow_fallbacks: false,
      require_parameters: true,
      data_collection: "deny",
      zdr: true,
      sort: { by: "latency", partition: "none" },
      quantizations: ["fp16"],
      max_price: { prompt: 1.5 },
      preferred_min_throughput: { p90: 40 },
      preferred_max_latency: { p90: 2.5 },
    }),
    OPENROUTER_SERVICE_TIER: "priority",
    OPENROUTER_TRANSFORMS: "middle-out",
    OPENROUTER_PROMPT_CACHING: "true",
    OPENROUTER_PARALLEL_TOOL_CALLS: "true",
    OPENROUTER_APP_CATEGORIES: "general-chat, personal-agent",
    OPENROUTER_APP_VISIBILITY: "hidden",
    OPENROUTER_VALIDATE_MODEL: "false",
    OPENROUTER_REASONING_MAX_TOKENS: "512",
    OPENROUTER_WEB_SEARCH_ENGINE: "exa",
    OPENROUTER_WEB_SEARCH_CONTEXT_SIZE: "high",
    OPENROUTER_WEB_FETCH_MAX_CONTENT_TOKENS: "4000",
    OPENROUTER_DATETIME_TIMEZONE: "Europe/London",
    HISTORY_MAX_MESSAGES: "8",
    HISTORY_MAX_TOKENS: "1200",
    HISTORY_ARCHIVE_MAX_MESSAGES: "100",
    MEMORY_SUMMARY: "false",
    MEMORY_SUMMARY_BATCH: "5",
    MEMORY_SUMMARY_MAX_TOKENS: "200",
    MEMORY_RETRIEVAL_LIMIT: "2",
    MEMORY_MAX_FACTS: "10",
    USER_MEMORY_IN_GUILDS: "false",
    HISTORY_TTL_MS: "0",
    STORE_PATH: "none",
    BOT_PREFIX: "/",
    BOT_NAME: "helper",
    RESPOND_TO_NAME: "false",
    CONVERSATION_WINDOW_MS: "2500",
    CONVERSATION_MAX_FOLLOWUPS: "4",
    PROACTIVE_REPLIES: "true",
    PROACTIVE_CHANCE: "0.25",
    PROACTIVE_COOLDOWN_MS: "30000",
    MULTI_MESSAGE_REPLIES: "false",
    MAX_REPLY_MESSAGES: "2",
    MULTI_MESSAGE_MIN_CHARS: "100",
    REPLY_DELAY_MS: "0",
    RESPOND_TO_ALL: "yes",
    ALLOWED_GUILD_IDS: "g1, g2 ,, ",
    ALLOWED_CHANNEL_IDS: "c1,c2",
    RATE_LIMIT_PER_MINUTE: "0",
    MAX_INPUT_CHARS: "999",
    LOG_LEVEL: "debug",
    BOT_STATUS: "idle",
    BOT_ACTIVITY: "thinking about cats",
    BOT_LOCALE: "de-DE",
    TURN_TIMEOUT_MS: "45000",
    INSULT_RESPONSE: "profane",
    MAX_INPUT_IMAGES: "1",
    MAX_INPUT_IMAGE_BYTES: "2000000",
    OPENROUTER_VISION_MODEL: "deepseek/deepseek-v4-flash-vision-exp",
    FLUXER_INSTANCE_ORIGIN: "https://chat.example.com",
  });

  assert.equal(config.openrouterModel, "anthropic/claude-3.5-sonnet");
  assert.equal(config.openrouterBaseUrl, "https://proxy.example.com/v1");
  assert.deepEqual(config.openrouterModels, ["a/b", "c/d"]);
  assert.deepEqual(config.openrouterProvider, {
    order: ["anthropic", "openai"],
    only: ["anthropic"],
    ignore: ["openai"],
    allowFallbacks: false,
    requireParameters: true,
    dataCollection: "deny",
    zdr: true,
    sort: { by: "latency", partition: "none" },
    quantizations: ["fp16"],
    maxPrice: { prompt: 1.5 },
    preferredMinThroughput: { p90: 40 },
    preferredMaxLatency: { p90: 2.5 },
  });
  assert.equal(config.openrouterServiceTier, "priority");
  assert.deepEqual(config.openrouterTransforms, ["middle-out"]);
  assert.equal(config.openrouterPromptCaching, true);
  assert.equal(config.openrouterParallelToolCalls, true);
  assert.deepEqual(config.openrouterCategories, ["general-chat", "personal-agent"]);
  assert.equal(config.openrouterAppVisibility, "hidden");
  assert.equal(config.openrouterValidateModel, false);
  assert.equal(config.openrouterReasoningMaxTokens, 512);
  assert.equal(config.openrouterWebSearchEngine, "exa");
  assert.equal(config.openrouterWebSearchContextSize, "high");
  assert.equal(config.openrouterWebFetchMaxContentTokens, 4000);
  assert.equal(config.openrouterDatetimeTimezone, "Europe/London");
  assert.equal(config.openrouterSiteUrl, "https://example.com");
  assert.equal(config.openrouterSiteName, "My Companion");
  assert.equal(config.systemPrompt, "Be brief.");
  assert.equal(config.maxTokens, 1024);
  assert.equal(config.temperature, 0.25);
  assert.equal(config.maxHistoryMessages, 8);
  assert.equal(config.historyMaxTokens, 1200);
  assert.equal(config.historyArchiveMaxMessages, 100);
  assert.equal(config.memorySummary, false);
  assert.equal(config.memorySummaryBatch, 5);
  assert.equal(config.memorySummaryMaxTokens, 200);
  assert.equal(config.memoryRetrievalLimit, 2);
  assert.equal(config.memoryMaxFacts, 10);
  assert.equal(config.userMemoryInGuilds, false);
  assert.equal(config.historyTtlMs, 0);
  assert.equal(config.storePath, null);
  assert.equal(config.prefix, "/");
  assert.equal(config.botName, "helper");
  assert.equal(config.respondToName, false);
  assert.equal(config.conversationWindowMs, 2500);
  assert.equal(config.conversationMaxFollowUps, 4);
  assert.equal(config.proactiveReplies, true);
  assert.equal(config.proactiveChance, 0.25);
  assert.equal(config.proactiveCooldownMs, 30_000);
  assert.equal(config.multiMessageReplies, false);
  assert.equal(config.maxReplyMessages, 2);
  assert.equal(config.multiMessageMinChars, 100);
  assert.equal(config.replyDelayMs, 0);
  assert.equal(config.respondToAll, true);
  assert.deepEqual([...config.allowedGuildIds], ["g1", "g2"]);
  assert.deepEqual([...config.allowedChannelIds], ["c1", "c2"]);
  assert.equal(config.rateLimitPerMinute, 0);
  assert.equal(config.maxInputChars, 999);
  assert.equal(config.logLevel, "debug");
  assert.equal(config.botStatus, "idle");
  assert.equal(config.botActivity, "thinking about cats");
  assert.equal(config.botLocale, "de-DE");
  assert.equal(config.turnTimeoutMs, 45_000);
  assert.equal(config.insultResponse, "profane");
  assert.equal(config.maxInputImages, 1);
  assert.equal(config.maxInputImageBytes, 2_000_000);
  assert.equal(config.visionModel, "deepseek/deepseek-v4-flash-vision-exp");
  assert.equal(config.fluxerInstanceOrigin, "https://chat.example.com");
});

test("throws on missing required variables", () => {
  assert.throws(() => loadConfig({ OPENROUTER_API_KEY: "k" }), /FLUXER_BOT_TOKEN/);
  assert.throws(() => loadConfig({ FLUXER_BOT_TOKEN: "t" }), /OPENROUTER_API_KEY/);
});

test("rejects invalid values without echoing secrets", () => {
  const secret = "super-secret-bot-token-12345";
  assert.throws(
    () => loadConfig({ ...baseEnv, FLUXER_BOT_TOKEN: secret, OPENROUTER_MAX_TOKENS: "abc" }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /OPENROUTER_MAX_TOKENS/);
      assert.ok(!error.message.includes(secret));
      return true;
    },
  );
  assert.throws(() => loadConfig({ ...baseEnv, OPENROUTER_TEMPERATURE: "3" }), /OPENROUTER_TEMPERATURE/);
  assert.throws(() => loadConfig({ ...baseEnv, RESPOND_TO_ALL: "maybe" }), /RESPOND_TO_ALL/);
  assert.throws(() => loadConfig({ ...baseEnv, RESPOND_TO_NAME: "maybe" }), /RESPOND_TO_NAME/);
  assert.throws(() => loadConfig({ ...baseEnv, CONVERSATION_WINDOW_MS: "99999" }), /CONVERSATION_WINDOW_MS/);
  assert.throws(() => loadConfig({ ...baseEnv, PROACTIVE_CHANCE: "2" }), /PROACTIVE_CHANCE/);
  assert.throws(() => loadConfig({ ...baseEnv, MAX_REPLY_MESSAGES: "9" }), /MAX_REPLY_MESSAGES/);
  assert.throws(() => loadConfig({ ...baseEnv, REPLY_DELAY_MS: "-1" }), /REPLY_DELAY_MS/);
  assert.throws(() => loadConfig({ ...baseEnv, LOG_LEVEL: "verbose" }), /LOG_LEVEL/);
  assert.throws(() => loadConfig({ ...baseEnv, RATE_LIMIT_PER_MINUTE: "-1" }), /RATE_LIMIT_PER_MINUTE/);
  assert.throws(() => loadConfig({ ...baseEnv, BOT_STATUS: "sleeping" }), /BOT_STATUS/);
  assert.throws(() => loadConfig({ ...baseEnv, BOT_LOCALE: "not a locale" }), /BOT_LOCALE/);
  assert.throws(() => loadConfig({ ...baseEnv, TURN_TIMEOUT_MS: "1" }), /TURN_TIMEOUT_MS/);
  assert.throws(() => loadConfig({ ...baseEnv, OPENROUTER_PROVIDER_JSON: "{" }), /OPENROUTER_PROVIDER_JSON/);
  assert.throws(
    () => loadConfig({ ...baseEnv, OPENROUTER_PROVIDER_JSON: "[]" }),
    /OPENROUTER_PROVIDER_JSON/,
  );
  assert.throws(
    () => loadConfig({ ...baseEnv, OPENROUTER_PROVIDER_JSON: '{"nope":true}' }),
    /unknown key/i,
  );
  assert.throws(
    () => loadConfig({ ...baseEnv, OPENROUTER_PROVIDER_JSON: '{"data_collection":"maybe"}' }),
    /data_collection/,
  );
  assert.throws(() => loadConfig({ ...baseEnv, OPENROUTER_SERVICE_TIER: "turbo" }), /OPENROUTER_SERVICE_TIER/);
  assert.throws(() => loadConfig({ ...baseEnv, OPENROUTER_TRANSFORMS: "shrink" }), /OPENROUTER_TRANSFORMS/);
  assert.throws(() => loadConfig({ ...baseEnv, OPENROUTER_APP_VISIBILITY: "secret" }), /OPENROUTER_APP_VISIBILITY/);
  assert.throws(() => loadConfig({ ...baseEnv, OPENROUTER_WEB_SEARCH_ENGINE: "google" }), /OPENROUTER_WEB_SEARCH_ENGINE/);
  assert.throws(() => loadConfig({ ...baseEnv, OPENROUTER_DATETIME_TIMEZONE: "not a zone" }), /OPENROUTER_DATETIME_TIMEZONE/);
  assert.throws(() => loadConfig({ ...baseEnv, OPENROUTER_REASONING_MAX_TOKENS: "0" }), /OPENROUTER_REASONING_MAX_TOKENS/);
  assert.throws(() => loadConfig({ ...baseEnv, INSULT_RESPONSE: "slurs" }), /INSULT_RESPONSE/);
  assert.throws(() => loadConfig({ ...baseEnv, MAX_INPUT_IMAGES: "9" }), /MAX_INPUT_IMAGES/);
  assert.throws(() => loadConfig({ ...baseEnv, MAX_INPUT_IMAGE_BYTES: "0" }), /MAX_INPUT_IMAGE_BYTES/);
});

test("default companion prompt is reliable, lowercase, anti-corporate-slop and kaomoji-aware", () => {
  assert.equal(DEFAULT_SYSTEM_PROMPT, DEFAULT_SYSTEM_PROMPT.toLowerCase());
  assert.doesNotMatch(DEFAULT_SYSTEM_PROMPT, /\p{Extended_Pictographic}/u);

  const prompt = DEFAULT_SYSTEM_PROMPT.toLowerCase();
  assert.match(prompt, /reliable/);
  assert.match(prompt, /genuinely helpful/);
  assert.match(prompt, /don't write corporate slop/);
  assert.match(prompt, /honest about uncertainty/);
  assert.match(prompt, /kaomoji/);
  assert.match(prompt, /lowercase/);
  assert.match(prompt, /image: https:\/\//);
  assert.match(prompt, /cannot generate images/);
  assert.doesNotMatch(prompt, /ducks|socks/);
});

test("parses bridge support settings", () => {
  const config = loadConfig({
    ...baseEnv,
    RESPOND_TO_BRIDGED_MESSAGES: "true",
    BRIDGE_RESPOND_TO_ALL: "true",
    BRIDGE_WEBHOOK_IDS: "w1, w2 ,, ",
  });
  assert.equal(config.respondToBridgedMessages, true);
  assert.equal(config.bridgeRespondToAll, true);
  assert.deepEqual([...config.bridgeWebhookIds], ["w1", "w2"]);
  assert.throws(
    () => loadConfig({ ...baseEnv, RESPOND_TO_BRIDGED_MESSAGES: "maybe" }),
    /RESPOND_TO_BRIDGED_MESSAGES/,
  );
});

test("parses and validates OpenRouter server tools", () => {
  const defaults = loadConfig(baseEnv);
  assert.deepEqual([...defaults.openrouterServerTools], ["web_search", "datetime"]);

  const custom = loadConfig({
    ...baseEnv,
    OPENROUTER_SERVER_TOOLS: "web-fetch, web_search",
    OPENROUTER_WEB_SEARCH_MAX_RESULTS: "3",
    OPENROUTER_WEB_SEARCH_MAX_USES: "1",
    OPENROUTER_MAX_TOOL_CALLS: "2",
  });
  assert.deepEqual([...custom.openrouterServerTools], ["web_fetch", "web_search"]);
  assert.equal(custom.openrouterWebSearchMaxResults, 3);
  assert.equal(custom.openrouterWebSearchMaxUses, 1);
  assert.equal(custom.openrouterMaxToolCalls, 2);

  assert.deepEqual([...loadConfig({ ...baseEnv, OPENROUTER_SERVER_TOOLS: "none" }).openrouterServerTools], []);
  assert.deepEqual([...loadConfig({ ...baseEnv, OPENROUTER_SERVER_TOOLS: "off" }).openrouterServerTools], []);
  assert.throws(
    () => loadConfig({ ...baseEnv, OPENROUTER_SERVER_TOOLS: "shell" }),
    /OPENROUTER_SERVER_TOOLS/,
  );
});

test("allows disabling startup API key validation", () => {
  assert.equal(loadConfig({ ...baseEnv, OPENROUTER_VALIDATE_KEY: "false" }).validateOpenRouterKey, false);
  assert.equal(loadConfig({ ...baseEnv, OPENROUTER_VALIDATE_KEY: "true" }).validateOpenRouterKey, true);
  assert.throws(() => loadConfig({ ...baseEnv, OPENROUTER_VALIDATE_KEY: "maybe" }), /OPENROUTER_VALIDATE_KEY/);
});

test("parse reasoning effort values and allow turning thinking off", () => {
  assert.equal(loadConfig({ ...baseEnv, OPENROUTER_REASONING_EFFORT: "high" }).reasoningEffort, "high");
  assert.equal(loadConfig({ ...baseEnv, OPENROUTER_REASONING_EFFORT: "LOW" }).reasoningEffort, "low");
  assert.equal(loadConfig({ ...baseEnv, OPENROUTER_REASONING_EFFORT: "none" }).reasoningEffort, "none");
  assert.equal(loadConfig({ ...baseEnv, OPENROUTER_REASONING_EFFORT: "off" }).reasoningEffort, null);
  assert.equal(loadConfig({ ...baseEnv, OPENROUTER_REASONING_EFFORT: "disabled" }).reasoningEffort, null);
  assert.throws(
    () => loadConfig({ ...baseEnv, OPENROUTER_REASONING_EFFORT: "turbo" }),
    /OPENROUTER_REASONING_EFFORT/,
  );
});

test("allows disabling persistence with empty or off values", () => {
  assert.equal(loadConfig({ ...baseEnv, STORE_PATH: "" }).storePath, null);
  assert.equal(loadConfig({ ...baseEnv, STORE_PATH: "off" }).storePath, null);
  assert.equal(loadConfig({ ...baseEnv, STORE_PATH: "false" }).storePath, null);
  assert.equal(loadConfig({ ...baseEnv, STORE_PATH: "/tmp/vx.json" }).storePath, "/tmp/vx.json");
});

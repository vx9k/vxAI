import { loadEnvFile } from "node:process";
import { attachHandlers, createFluxerClient } from "./bot.js";
import { loadConfig } from "./config.js";
import { RecentIdSet } from "./dedupe.js";
import { resolveImageAttachments, type ImageCandidate } from "./images.js";
import { KeyedQueue } from "./keyed-queue.js";
import { createLogger } from "./logger.js";
import { ConversationMemory } from "./memory.js";
import { OpenRouterClient } from "./openrouter.js";
import { RateLimiter } from "./rate-limit.js";
import { verifyOpenRouterKey, verifyOpenRouterModel } from "./startup.js";

async function main(): Promise<void> {
  try {
    // Optional .env file in the working directory; existing env vars win.
    loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const config = loadConfig();
  const logger = createLogger(config.logLevel);

  const memory = new ConversationMemory({
    path: config.storePath,
    maxMessages: config.maxHistoryMessages,
    maxArchiveMessages: config.historyArchiveMaxMessages,
    maxFacts: config.memoryMaxFacts,
    ttlMs: config.historyTtlMs,
    maxChannels: config.maxChannels,
    logger,
  });
  memory.load();

  const ai = new OpenRouterClient({
    apiKey: config.openrouterApiKey,
    baseUrl: config.openrouterBaseUrl,
    defaultModel: config.openrouterModel,
    timeoutMs: config.requestTimeoutMs,
    maxRetries: config.maxRetries,
    siteUrl: config.openrouterSiteUrl,
    siteName: config.openrouterSiteName,
    models: config.openrouterModels,
    provider: config.openrouterProvider,
    transforms: config.openrouterTransforms,
    serviceTier: config.openrouterServiceTier,
    parallelToolCalls: config.openrouterParallelToolCalls,
    promptCaching: config.openrouterPromptCaching,
    categories: config.openrouterCategories,
    appVisibility: config.openrouterAppVisibility,
  });

  await verifyOpenRouterKey(ai, {
    enabled: config.validateOpenRouterKey,
    logger,
  });

  if (config.openrouterValidateModel) {
    await verifyOpenRouterModel(ai, {
      model: config.openrouterModel,
      historyMaxTokens: config.historyMaxTokens,
      maxTokens: config.maxTokens,
      strict: config.openrouterBaseUrl === "https://openrouter.ai/api/v1",
      logger,
    });
  }

  const client = await createFluxerClient(config);
  const deps = {
    config,
    client,
    memory,
    ai,
    logger,
    rateLimiter: new RateLimiter(config.rateLimitPerMinute),
    queue: new KeyedQueue(),
    activeThreads: new Set<string>(),
    conversationWindows: new Map<string, { until: number; followUps: number }>(),
    mutedChannels: new Set<string>(),
    proactiveCooldowns: new Map<string, number>(),
    seenMessages: new RecentIdSet(5000),
    now: () => Date.now(),
    random: () => Math.random(),
    resolveImages: (candidates: ImageCandidate[], maxImages: number) =>
      resolveImageAttachments(candidates, maxImages),
  };
  attachHandlers(deps);

  let shuttingDown = false;
  const shutdown = async (signal: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`Received ${signal}, shutting down`);
    try {
      await client.destroy();
    } catch (error) {
      logger.warn("Error while disconnecting", { error: error instanceof Error ? error.message : String(error) });
    }
    try {
      await memory.close();
    } catch (error) {
      logger.warn("Error while closing memory", { error: error instanceof Error ? error.message : String(error) });
    }
    process.exit(exitCode);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  // A single bad turn must not take the whole companion offline. Log it,
  // keep serving, and only exit for an exception that may have corrupted state.
  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection", {
      error: reason instanceof Error ? reason.message : String(reason),
    });
  });

  process.on("uncaughtException", (error) => {
    logger.error("Uncaught exception", { error: error.message });
    void shutdown("uncaughtException", 1);
  });

  logger.info("Starting vxAI", {
    model: config.openrouterModel,
    instance: config.fluxerInstanceOrigin ?? "hosted Fluxer",
  });

  await client.login(config.fluxerBotToken);
}

main().catch((error: unknown) => {
  // Only the message is printed: it never contains tokens or API keys.
  console.error(`vxAI failed to start: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});

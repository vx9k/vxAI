import assert from "node:assert/strict";
import { test } from "node:test";
import type { Logger } from "../src/logger.js";
import { OpenRouterError, type OpenRouterKeyInfo, type OpenRouterModelInfo } from "../src/openrouter.js";
import { verifyOpenRouterKey, verifyOpenRouterModel } from "../src/startup.js";

function createLogger() {
  const lines: Array<{ level: string; message: string; meta?: Record<string, unknown> }> = [];
  const logger: Logger = {
    debug: (message, meta) => lines.push({ level: "debug", message, ...(meta ? { meta } : {}) }),
    info: (message, meta) => lines.push({ level: "info", message, ...(meta ? { meta } : {}) }),
    warn: (message, meta) => lines.push({ level: "warn", message, ...(meta ? { meta } : {}) }),
    error: (message, meta) => lines.push({ level: "error", message, ...(meta ? { meta } : {}) }),
  };
  return { logger, lines };
}

function info(): OpenRouterKeyInfo {
  return {
    label: "my key",
    limit: 100,
    limitRemaining: 42.5,
    usage: 57.5,
    usageDaily: 1.5,
    usageWeekly: 7.5,
    usageMonthly: 20.5,
    limitReset: "monthly",
    isFreeTier: false,
    expiresAt: null,
    freeModelRequestsRemaining: null,
    allowedDataRegions: null,
  };
}

test("validates the key and logs safe key metadata", async () => {
  const { logger, lines } = createLogger();
  let calls = 0;
  const result = await verifyOpenRouterKey(
    {
      validateKey: async () => {
        calls += 1;
        return info();
      },
    },
    { enabled: true, logger },
  );

  assert.equal(calls, 1);
  assert.deepEqual(result, info());
  const log = lines.find((line) => line.level === "info");
  assert.ok(log);
  assert.match(log.message, /valid/i);
  assert.equal(log.meta?.label, "my key");
  assert.equal(log.meta?.usageUsd, 57.5);
});

test("skips validation when disabled", async () => {
  const { logger, lines } = createLogger();
  let calls = 0;
  const result = await verifyOpenRouterKey(
    {
      validateKey: async () => {
        calls += 1;
        return info();
      },
    },
    { enabled: false, logger },
  );

  assert.equal(calls, 0);
  assert.equal(result, null);
  assert.ok(lines.some((line) => line.level === "debug" && /skipping/i.test(line.message)));
});

test("turns a 401 into an actionable startup error", async () => {
  const { logger } = createLogger();
  await assert.rejects(
    () =>
      verifyOpenRouterKey(
        {
          validateKey: async () => {
            throw new OpenRouterError("OpenRouter returned HTTP 401: User not found.", { status: 401 });
          },
        },
        { enabled: true, logger },
      ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /OPENROUTER_API_KEY/);
      assert.match(error.message, /401/);
      assert.match(error.message, /openrouter\.ai\/keys/);
      assert.match(error.message, /User not found/);
      return true;
    },
  );
});

test("wraps other validation failures with context", async () => {
  const { logger } = createLogger();
  await assert.rejects(
    () =>
      verifyOpenRouterKey(
        {
          validateKey: async () => {
            throw new OpenRouterError("Could not reach OpenRouter", { retryable: true });
          },
        },
        { enabled: true, logger },
      ),
    /Could not validate OPENROUTER_API_KEY: Could not reach OpenRouter/,
  );
});

function modelInfo(overrides: Partial<OpenRouterModelInfo> = {}): OpenRouterModelInfo {
  return {
    id: "deepseek/deepseek-v4.1-flash",
    name: "DeepSeek Flash",
    contextLength: 128_000,
    maxCompletionTokens: 8192,
    promptPricePerToken: 0.0000002,
    completionPricePerToken: 0.0000008,
    inputModalities: ["text"],
    outputModalities: ["text"],
    supportedParameters: ["temperature", "tools"],
    ...overrides,
  };
}

test("validates the model and logs catalog metadata", async () => {
  const { logger, lines } = createLogger();
  const result = await verifyOpenRouterModel(
    { fetchModel: async () => modelInfo() },
    { model: "deepseek/deepseek-v4.1-flash", historyMaxTokens: 6000, maxTokens: 600, logger },
  );

  assert.equal(result?.id, "deepseek/deepseek-v4.1-flash");
  const log = lines.find((line) => line.level === "info" && /model is available/i.test(line.message));
  assert.ok(log);
  assert.equal(log.meta?.contextLength, 128_000);
  assert.ok(Math.abs(Number(log.meta?.promptUsdPerMillion) - 0.2) < 1e-9);
});

test("fails startup when the primary model does not exist", async () => {
  const { logger } = createLogger();
  await assert.rejects(
    () =>
      verifyOpenRouterModel(
        {
          fetchModel: async () => {
            throw new OpenRouterError("OpenRouter returned HTTP 404: not found", { status: 404 });
          },
        },
        { model: "missing/model", historyMaxTokens: 6000, maxTokens: 600, logger },
      ),
    /OPENROUTER_MODEL "missing\/model" was not found/,
  );
});

test("warns and continues when the catalog is unreachable", async () => {
  const { logger, lines } = createLogger();
  const result = await verifyOpenRouterModel(
    {
      fetchModel: async () => {
        throw new OpenRouterError("Could not reach OpenRouter", { retryable: true });
      },
    },
    { model: "m", historyMaxTokens: 6000, maxTokens: 600, logger },
  );

  assert.equal(result, null);
  assert.ok(lines.some((line) => line.level === "warn" && /could not validate/i.test(line.message)));
});

test("warns when the model context is smaller than the configured budget", async () => {
  const { logger, lines } = createLogger();
  await verifyOpenRouterModel(
    { fetchModel: async () => modelInfo({ contextLength: 4000 }) },
    { model: "m", historyMaxTokens: 6000, maxTokens: 600, logger },
  );

  assert.ok(
    lines.some((line) => line.level === "warn" && /context budget/i.test(line.message)),
  );
});

test("does not fail startup for a missing model behind a custom gateway", async () => {
  const { logger, lines } = createLogger();
  const result = await verifyOpenRouterModel(
    {
      fetchModel: async () => {
        throw new OpenRouterError("OpenRouter returned HTTP 404: not found", { status: 404 });
      },
    },
    { model: "custom/model", historyMaxTokens: 6000, maxTokens: 600, strict: false, logger },
  );

  assert.equal(result, null);
  assert.ok(lines.some((line) => line.level === "warn" && /not found in the catalog/i.test(line.message)));
});

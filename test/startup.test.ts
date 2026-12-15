import assert from "node:assert/strict";
import { test } from "node:test";
import type { Logger } from "../src/logger.js";
import { OpenRouterError, type OpenRouterKeyInfo } from "../src/openrouter.js";
import { verifyOpenRouterKey } from "../src/startup.js";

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
    isFreeTier: false,
    expiresAt: null,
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

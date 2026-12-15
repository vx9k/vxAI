import assert from "node:assert/strict";
import { test } from "node:test";
import { startTyping } from "../src/typing.js";

const tick = (ms = 5) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test("sends typing immediately and keeps refreshing it", async () => {
  let calls = 0;
  const stop = startTyping({ sendTyping: async () => void (calls += 1) }, { intervalMs: 10 });

  await tick(32);
  stop();

  assert.ok(calls >= 3, `expected at least 3 typing calls, got ${calls}`);
});

test("stops refreshing after the returned function is called", async () => {
  let calls = 0;
  const stop = startTyping({ sendTyping: async () => void (calls += 1) }, { intervalMs: 5 });

  await tick(12);
  stop();
  const afterStop = calls;
  await tick(20);

  assert.equal(calls, afterStop);
});

test("does nothing without a channel and survives send failures", async () => {
  const stopMissing = startTyping(null, { intervalMs: 5 });
  stopMissing();

  const errors: unknown[] = [];
  const stop = startTyping(
    {
      sendTyping: async () => {
        throw new Error("nope");
      },
    },
    { intervalMs: 5, onError: (error) => errors.push(error) },
  );

  await tick(16);
  stop();
  assert.ok(errors.length >= 1);
});

test("does not overlap typing requests", async () => {
  let calls = 0;
  const gate: { release: (() => void) | null } = { release: null };
  const stop = startTyping(
    {
      sendTyping: async () => {
        calls += 1;
        await new Promise<void>((resolve) => {
          gate.release = resolve;
        });
      },
    },
    { intervalMs: 5 },
  );

  await tick(20);
  assert.equal(calls, 1);
  gate.release?.();
  stop();
});

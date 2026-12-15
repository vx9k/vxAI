import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_TRACKED_THREADS, currentThread, trackThread, untrackThread } from "../src/threads.js";

test("tracks threads and keeps the newest position", () => {
  const threads = new Set<string>();
  trackThread(threads, "t1");
  trackThread(threads, "t2");
  trackThread(threads, "t1");

  assert.deepEqual([...threads], ["t2", "t1"]);
});

test("untracks archived or deleted threads and ignores empty ids", () => {
  const threads = new Set<string>(["t1"]);
  untrackThread(threads, "t1");
  untrackThread(threads, "");
  assert.equal(threads.size, 0);
});

test("evicts the oldest threads beyond the cap", () => {
  const threads = new Set<string>();
  trackThread(threads, "t1", 2);
  trackThread(threads, "t2", 2);
  trackThread(threads, "t3", 2);

  assert.deepEqual([...threads], ["t2", "t3"]);
  assert.equal(MAX_TRACKED_THREADS, 500);
});

test("returns a channel only when it is a thread", () => {
  const thread = { id: "t1", isThread: () => true, setArchived: async () => undefined };
  const channel = { id: "c1", isThread: () => false };
  assert.equal(currentThread(thread)?.id, "t1");
  assert.equal(currentThread(channel), null);
});

test("treats missing or throwing guards as not-a-thread", () => {
  assert.equal(currentThread(null), null);
  assert.equal(currentThread({ id: "c1" }), null);
  assert.equal(
    currentThread({
      id: "c1",
      isThread: () => {
        throw new Error("bad channel");
      },
    }),
    null,
  );
});

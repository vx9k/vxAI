import assert from "node:assert/strict";
import { test } from "node:test";
import { KeyedQueue } from "../src/keyed-queue.js";

const tick = (ms = 5) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test("runs tasks with the same key serially", async () => {
  const queue = new KeyedQueue();
  const order: string[] = [];

  const first = queue.run("c1", async () => {
    order.push("a-start");
    await tick(20);
    order.push("a-end");
    return "a";
  });
  const second = queue.run("c1", async () => {
    order.push("b-start");
    await tick(1);
    order.push("b-end");
    return "b";
  });

  assert.deepEqual(await Promise.all([first, second]), ["a", "b"]);
  assert.deepEqual(order, ["a-start", "a-end", "b-start", "b-end"]);
});

test("runs tasks with different keys concurrently", async () => {
  const queue = new KeyedQueue();
  const order: string[] = [];

  const first = queue.run("c1", async () => {
    order.push("a-start");
    await tick(20);
    order.push("a-end");
  });
  const second = queue.run("c2", async () => {
    order.push("b-start");
    await tick(1);
    order.push("b-end");
  });

  await Promise.all([first, second]);
  assert.deepEqual(order, ["a-start", "b-start", "b-end", "a-end"]);
});

test("a failing task does not block later tasks for the same key", async () => {
  const queue = new KeyedQueue();
  await assert.rejects(
    () =>
      queue.run("c1", async () => {
        throw new Error("boom");
      }),
    /boom/,
  );
  assert.equal(await queue.run("c1", async () => "ok"), "ok");
});

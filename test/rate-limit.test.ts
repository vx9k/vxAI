import assert from "node:assert/strict";
import { test } from "node:test";
import { RateLimiter } from "../src/rate-limit.js";

test("allows requests up to the limit then blocks", () => {
  const limiter = new RateLimiter(2, 60_000);
  assert.equal(limiter.check("u1", 1_000).allowed, true);
  assert.equal(limiter.check("u1", 2_000).allowed, true);
  const blocked = limiter.check("u1", 3_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterMs, 58_000);
});

test("tracks users independently", () => {
  const limiter = new RateLimiter(1, 60_000);
  assert.equal(limiter.check("u1", 1_000).allowed, true);
  assert.equal(limiter.check("u1", 2_000).allowed, false);
  assert.equal(limiter.check("u2", 2_000).allowed, true);
});

test("allows again after the window passes", () => {
  const limiter = new RateLimiter(1, 1_000);
  assert.equal(limiter.check("u1", 1_000).allowed, true);
  assert.equal(limiter.check("u1", 1_500).allowed, false);
  assert.equal(limiter.check("u1", 2_001).allowed, true);
});

test("limit of 0 disables limiting", () => {
  const limiter = new RateLimiter(0, 1_000);
  for (let i = 0; i < 100; i += 1) {
    assert.equal(limiter.check("u1", i).allowed, true);
  }
});

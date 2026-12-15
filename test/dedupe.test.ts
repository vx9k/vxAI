import assert from "node:assert/strict";
import { test } from "node:test";
import { RecentIdSet } from "../src/dedupe.js";

test("reports the first sighting and then duplicates", () => {
  const seen = new RecentIdSet(10);
  assert.equal(seen.add("m1"), true);
  assert.equal(seen.add("m1"), false);
  assert.equal(seen.has("m1"), true);
  assert.equal(seen.has("m2"), false);
});

test("evicts the oldest ids when the limit is reached", () => {
  const seen = new RecentIdSet(3);
  assert.equal(seen.add("m1"), true);
  assert.equal(seen.add("m2"), true);
  assert.equal(seen.add("m3"), true);
  assert.equal(seen.add("m4"), true);
  assert.equal(seen.has("m1"), false);
  assert.equal(seen.has("m4"), true);
  assert.ok(seen.size <= 3);
});

test("ignores empty ids and clamps tiny limits", () => {
  const seen = new RecentIdSet(0);
  assert.equal(seen.add(""), false);
  assert.equal(seen.has(""), false);
  assert.equal(seen.add("a"), true);
  assert.equal(seen.add("b"), true);
  assert.equal(seen.size, 1);
  assert.equal(seen.has("a"), false);
  assert.equal(seen.has("b"), true);
});

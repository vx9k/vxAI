import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDate, formatUptime } from "../src/format.js";

test("formats seconds", () => {
  assert.equal(formatUptime(0), "0s");
  assert.equal(formatUptime(59_000), "59s");
});

test("formats minutes and hours", () => {
  assert.equal(formatUptime(90_000), "1m");
  assert.equal(formatUptime(3_661_000), "1h 1m");
});

test("formats days and handles unknown values", () => {
  assert.equal(formatUptime(90_000_000), "1d 1h");
  assert.equal(formatUptime(null), "unknown");
  assert.equal(formatUptime(-1), "unknown");
});

test("formats stable calendar dates", () => {
  assert.equal(formatDate(new Date("2025-01-02T03:04:05.000Z")), "2025-01-02");
  assert.equal(formatDate(new Date("invalid")), "unknown");
  assert.equal(formatDate(null), "unknown");
});

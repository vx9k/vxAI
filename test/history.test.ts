import assert from "node:assert/strict";
import { test } from "node:test";
import { filterStaleCapabilityClaims, isStaleCapabilityClaim } from "../src/history.js";
import type { StoredMessage } from "../src/memory.js";

function message(role: "user" | "assistant", content: string): StoredMessage {
  return { role, content, ts: 1 };
}

test("detects stale capability denials", () => {
  assert.equal(isStaleCapabilityClaim("i can't send images directly"), true);
  assert.equal(isStaleCapabilityClaim("i cannot view attachments"), true);
  assert.equal(isStaleCapabilityClaim("i don't have access to images"), true);
  assert.equal(isStaleCapabilityClaim("i can send images as attachments"), false);
  assert.equal(isStaleCapabilityClaim("that picture is cute"), false);
});

test("filters only stale assistant claims", () => {
  const filtered = filterStaleCapabilityClaims([
    message("user", "here is an image"),
    message("assistant", "i can't see images"),
    message("assistant", "that image shows a cat"),
    message("user", "i can't see images either"),
  ]);
  assert.deepEqual(
    filtered.map((entry) => entry.content),
    ["here is an image", "that image shows a cat", "i can't see images either"],
  );
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { collectImageAttachments, type AttachmentLike } from "../src/vision.js";

function attachment(overrides: Partial<AttachmentLike> = {}): AttachmentLike {
  return {
    filename: "cat.png",
    contentType: "image/png",
    size: 1024,
    url: "https://cdn.example.com/cat.png",
    proxyUrl: null,
    expired: false,
    ...overrides,
  };
}

test("collects supported image attachments", () => {
  const images = collectImageAttachments([attachment()], 2, 10_000);
  assert.deepEqual(images, [
    {
      url: "https://cdn.example.com/cat.png",
      contentType: "image/png",
      filename: "cat.png",
    },
  ]);
});

test("ignores non-images, oversized files, expired URLs and missing URLs", () => {
  const images = collectImageAttachments(
    [
      attachment({ filename: "notes.txt", contentType: "text/plain" }),
      attachment({ filename: "huge.png", size: 20_000 }),
      attachment({ filename: "old.png", expired: true }),
      attachment({ filename: "nourl.png", url: null }),
    ],
    4,
    10_000,
  );
  assert.deepEqual(images, []);
});

test("uses proxyUrl when needed, deduplicates and respects the limit", () => {
  const images = collectImageAttachments(
    [
      attachment({ filename: "a.png", url: null, proxyUrl: "https://proxy.example.com/a.png" }),
      attachment({ filename: "b.png", url: "https://cdn.example.com/a.png" }),
      attachment({ filename: "c.png", url: "https://cdn.example.com/c.png" }),
    ],
    2,
    10_000,
  );
  assert.equal(images.length, 2);
  assert.equal(images[0]?.url, "https://proxy.example.com/a.png");
  assert.equal(images[1]?.url, "https://cdn.example.com/a.png");
});

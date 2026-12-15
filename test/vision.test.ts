import assert from "node:assert/strict";
import { test } from "node:test";
import { collectImageAttachments, withVisionTransform, type AttachmentLike } from "../src/vision.js";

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

test("asks the media proxy to resize stored attachments", () => {
  const images = collectImageAttachments(
    [attachment({ url: "https://fluxerusercontent.com/attachments/1/2/cat.png?ex=1&is=2&hm=abc" })],
    1,
    10_000,
  );
  assert.equal(
    images[0]?.url,
    "https://fluxerusercontent.com/attachments/1/2/cat.png?ex=1&is=2&hm=abc&width=1024",
  );
});

test("resizes signed external media but preserves an explicit size", () => {
  const external = withVisionTransform("https://media.example.com/external/sig/https://x.test/a.png");
  assert.match(external, /width=1024/);

  const explicit = "https://fluxerusercontent.com/attachments/1/a.png?width=320";
  assert.equal(withVisionTransform(explicit), explicit);
});

test("leaves unrelated, non-https and invalid URLs alone", () => {
  assert.equal(
    withVisionTransform("https://cdn.example.com/cat.png"),
    "https://cdn.example.com/cat.png",
  );
  assert.equal(withVisionTransform("http://fluxerusercontent.com/attachments/a.png"), "http://fluxerusercontent.com/attachments/a.png");
  assert.equal(withVisionTransform("not a url"), "not a url");
});

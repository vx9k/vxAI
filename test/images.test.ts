import assert from "node:assert/strict";
import { test } from "node:test";
import {
  extractImageCandidates,
  isSafeHttpUrl,
  isSafeImageUrl,
  resolveImageAttachments,
  resolvePageImage,
} from "../src/images.js";

test("extracts direct image markers and removes them from the text", () => {
  const result = extractImageCandidates(
    "found a kitty for you\nimage: https://cdn.example.com/kitty.png\nhope you like it",
  );
  assert.deepEqual(result.candidates, [{ url: "https://cdn.example.com/kitty.png", direct: true }]);
  assert.equal(result.text, "found a kitty for you\nhope you like it");
});

test("extracts markdown images and page candidates", () => {
  const result = extractImageCandidates(
    "look at this ![cat](https://example.com/cat.jpg)\nimage: https://example.com/cats",
    2,
  );
  assert.deepEqual(result.candidates, [
    { url: "https://example.com/cat.jpg", direct: true },
    { url: "https://example.com/cats", direct: false },
  ]);
  assert.equal(result.text, "look at this");
});

test("limits candidates and removes extra valid markers", () => {
  const result = extractImageCandidates(
    ["image: https://example.com/a.png", "image: https://example.com/b.gif"].join("\n"),
    1,
  );
  assert.deepEqual(result.candidates, [{ url: "https://example.com/a.png", direct: true }]);
  assert.equal(result.text, "");
});

test("leaves invalid or unsafe markers untouched", () => {
  const result = extractImageCandidates(
    ["image: http://example.com/a.png", "image: https://127.0.0.1/private.png"].join("\n"),
  );
  assert.deepEqual(result.candidates, []);
  assert.match(result.text, /http:\/\/example\.com/);
  assert.match(result.text, /127\.0\.0\.1/);
});

test("safe URL checks require https, a public host and image extensions for direct images", () => {
  assert.equal(isSafeHttpUrl("https://example.com/cats"), true);
  assert.equal(isSafeImageUrl("https://cdn.example.com/kitty.jpg"), true);
  assert.equal(isSafeImageUrl("https://cdn.example.com/kitty?format=webp"), true);

  assert.equal(isSafeHttpUrl("http://example.com/cats"), false);
  assert.equal(isSafeHttpUrl("https://127.0.0.1/cats"), false);
  assert.equal(isSafeImageUrl("https://localhost/kitty.png"), false);
  assert.equal(isSafeImageUrl("https://192.168.1.2/kitty.png"), false);
  assert.equal(isSafeImageUrl("https://169.254.169.254/kitty.png"), false);
  assert.equal(isSafeImageUrl("https://[::1]/kitty.png"), false);
  assert.equal(isSafeImageUrl("https://example.com/kitty.html"), false);
  assert.equal(isSafeImageUrl("https://example.com/kitty"), false);
  assert.equal(isSafeImageUrl("https://user:pass@example.com/kitty.png"), false);
  assert.equal(isSafeImageUrl("not a url"), false);
});

test("resolves a page's og:image into a direct image", async () => {
  let requested = "";
  const image = await resolvePageImage("https://example.com/cats", async (input) => {
    requested = String(input);
    return new Response(
      '<html><head><meta property="og:image" content="https://cdn.example.com/cat.jpg"></head></html>',
      { headers: { "content-type": "text/html" } },
    );
  });

  assert.equal(requested, "https://example.com/cats");
  assert.equal(image, "https://cdn.example.com/cat.jpg");
});

test("resolves relative twitter images and falls back to img tags", async () => {
  const relative = await resolvePageImage("https://example.com/cats/", async () =>
    new Response('<meta name="twitter:image" content="/img/cat.png">', {
      headers: { "content-type": "text/html" },
    }),
  );
  assert.equal(relative, "https://example.com/img/cat.png");

  const fallback = await resolvePageImage("https://example.com/cats", async () =>
    new Response('<html><body><img src="https://cdn.example.com/cat.webp"></body></html>', {
      headers: { "content-type": "text/html" },
    }),
  );
  assert.equal(fallback, "https://cdn.example.com/cat.webp");
});

test("rejects non-html pages and unsafe resolved images", async () => {
  const nonHtml = await resolvePageImage("https://example.com/file", async () =>
    new Response("not html", { headers: { "content-type": "application/pdf" } }),
  );
  assert.equal(nonHtml, null);

  const unsafe = await resolvePageImage("https://example.com/cats", async () =>
    new Response('<meta property="og:image" content="https://127.0.0.1/private.png">', {
      headers: { "content-type": "text/html" },
    }),
  );
  assert.equal(unsafe, null);
});

test("downloads direct candidates as real image bytes", async () => {
  let calls = 0;
  const images = await resolveImageAttachments(
    [{ url: "https://cdn.example.com/kitty.png", direct: true }],
    1,
    async () => {
      calls += 1;
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        headers: { "content-type": "image/png", "content-length": "4" },
      });
    },
  );
  assert.equal(calls, 1);
  assert.equal(images.length, 1);
  assert.equal(images[0]?.name, "image-1.png");
  assert.deepEqual([...(images[0]?.data ?? [])], [1, 2, 3, 4]);
});

test("rejects image responses with the wrong content type", async () => {
  const images = await resolveImageAttachments(
    [{ url: "https://cdn.example.com/kitty.png", direct: true }],
    1,
    async () => new Response("<html>nope</html>", { headers: { "content-type": "text/html" } }),
  );
  assert.deepEqual(images, []);
});

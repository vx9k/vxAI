import assert from "node:assert/strict";
import { test } from "node:test";
import { extractImages, isSafeImageUrl } from "../src/images.js";

test("extracts an image marker and removes it from the text", () => {
  const result = extractImages(
    "found a kitty for you\nimage: https://cdn.example.com/kitty.png\nhope you like it",
  );
  assert.equal(result.images.length, 1);
  assert.deepEqual(result.images[0], { name: "image-1.png", url: "https://cdn.example.com/kitty.png" });
  assert.equal(result.text, "found a kitty for you\nhope you like it");
});

test("extracts markdown images", () => {
  const result = extractImages("look at this ![cat](https://example.com/cat.jpg) so cute");
  assert.deepEqual(result.images, [{ name: "image-1.jpg", url: "https://example.com/cat.jpg" }]);
  assert.equal(result.text, "look at this  so cute");
});

test("limits attachments and removes extra valid markers", () => {
  const result = extractImages(
    [
      "image: https://example.com/a.png",
      "image: https://example.com/b.gif",
    ].join("\n"),
    1,
  );
  assert.deepEqual(result.images, [{ name: "image-1.png", url: "https://example.com/a.png" }]);
  assert.equal(result.text, "");
});

test("leaves invalid or unsafe markers untouched", () => {
  const result = extractImages(
    ["image: http://example.com/a.png", "image: https://127.0.0.1/private.png", "image: https://example.com/page"].join(
      "\n",
    ),
  );
  assert.deepEqual(result.images, []);
  assert.match(result.text, /http:\/\/example\.com/);
  assert.match(result.text, /127\.0\.0\.1/);
});

test("safe image URL checks require https, a public host and an image extension", () => {
  assert.equal(isSafeImageUrl("https://cdn.example.com/kitty.jpg"), true);
  assert.equal(isSafeImageUrl("https://cdn.example.com/kitty?format=webp"), true);

  assert.equal(isSafeImageUrl("http://cdn.example.com/kitty.jpg"), false);
  assert.equal(isSafeImageUrl("https://localhost/kitty.png"), false);
  assert.equal(isSafeImageUrl("https://127.0.0.1/kitty.png"), false);
  assert.equal(isSafeImageUrl("https://192.168.1.2/kitty.png"), false);
  assert.equal(isSafeImageUrl("https://169.254.169.254/kitty.png"), false);
  assert.equal(isSafeImageUrl("https://[::1]/kitty.png"), false);
  assert.equal(isSafeImageUrl("https://example.com/kitty.html"), false);
  assert.equal(isSafeImageUrl("https://example.com/kitty"), false);
  assert.equal(isSafeImageUrl("https://user:pass@example.com/kitty.png"), false);
  assert.equal(isSafeImageUrl("not a url"), false);
});

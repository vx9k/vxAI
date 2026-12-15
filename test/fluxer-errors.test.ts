import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyFluxerError, failureReply } from "../src/fluxer-errors.js";

test("classifies rate limits and keeps the retry delay", () => {
  const failure = classifyFluxerError({
    statusCode: 429,
    code: "RATE_LIMITED",
    retryAfter: 1.5,
    isRetryable: true,
  });

  assert.equal(failure.kind, "rate_limited");
  assert.equal(failure.status, 429);
  assert.equal(failure.retryable, true);
  assert.equal(failure.retryAfterMs, 1500);
});

test("classifies permission, not-found and validation failures", () => {
  assert.equal(classifyFluxerError({ statusCode: 403, code: "MISSING_PERMISSIONS" }).kind, "forbidden");
  assert.equal(classifyFluxerError({ statusCode: 404, code: "UNKNOWN_MESSAGE" }).kind, "not_found");
  assert.equal(classifyFluxerError({ statusCode: 400, code: "INVALID_FORM_BODY" }).kind, "invalid");
  assert.equal(classifyFluxerError({ code: "GUILD_NOT_FOUND" }).kind, "not_found");
});

test("classifies auth, server and network failures", () => {
  assert.equal(classifyFluxerError({ statusCode: 401 }).kind, "auth");

  const server = classifyFluxerError({ statusCode: 503 });
  assert.equal(server.kind, "server");
  assert.equal(server.retryable, true);

  const network = classifyFluxerError(new TypeError("fetch failed"));
  assert.equal(network.kind, "network");
  assert.equal(network.retryable, true);

  const reset = classifyFluxerError(Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }));
  assert.equal(reset.kind, "network");
});

test("failure replies are lowercase, actionable and never leak the original error", () => {
  const secret = "Authorization: Bot super-secret-token";
  const forbidden = failureReply({ statusCode: 403, message: secret }, "pin that message");
  assert.match(forbidden, /permission/);
  assert.ok(!forbidden.includes("super-secret-token"));
  assert.equal(forbidden, forbidden.toLowerCase());

  const limited = failureReply({ statusCode: 429, retryAfter: 2 }, "react");
  assert.match(limited, /rate limiting/);
  assert.match(limited, /2s/);

  const unknown = failureReply(new Error(secret), "do that");
  assert.ok(!unknown.includes("super-secret-token"));
  assert.match(unknown, /couldn't/);
});

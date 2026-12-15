/**
 * Turn Fluxer SDK/REST failures into stable, safe classifications.
 *
 * The REST layer in @fluxerjs/rest already retries 429s and transient
 * failures, so this module is about deciding what the bot should say and
 * whether a caller may retry, without leaking request details into chat.
 */

export type FluxerFailureKind =
  | "rate_limited"
  | "forbidden"
  | "not_found"
  | "invalid"
  | "auth"
  | "server"
  | "network"
  | "unknown";

export interface FluxerFailure {
  kind: FluxerFailureKind;
  status: number | null;
  code: string | null;
  retryable: boolean;
  retryAfterMs: number | null;
}

interface ErrorShape {
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
  retryAfter?: unknown;
  retryAfterMs?: unknown;
  isRetryable?: unknown;
  message?: unknown;
}

const NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "EPIPE",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_CLOSED",
]);

const NETWORK_MESSAGE = /fetch failed|socket hang up|network|timed out|timeout/i;

function asRecord(error: unknown): ErrorShape | null {
  if (!error || typeof error !== "object") return null;
  return error as ErrorShape;
}

function numeric(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function retryDelayMs(shape: ErrorShape | null): number | null {
  if (!shape) return null;
  const explicit = numeric(shape.retryAfterMs);
  if (explicit !== null) return Math.max(0, Math.min(explicit, 60_000));
  const seconds = numeric(shape.retryAfter);
  if (seconds !== null && seconds >= 0) return Math.max(0, Math.min(seconds * 1000, 60_000));
  return null;
}

function isNetworkError(shape: ErrorShape | null, code: string | null): boolean {
  if (code && NETWORK_CODES.has(code)) return true;
  const message = shape ? stringValue(shape.message) : null;
  return message !== null && NETWORK_MESSAGE.test(message);
}

function kindFromCode(code: string | null): FluxerFailureKind | null {
  if (!code) return null;
  if (code.includes("RATE_LIMIT")) return "rate_limited";
  if (code.includes("PERMISSION") || code.includes("FORBIDDEN") || code.startsWith("MISSING_")) {
    return "forbidden";
  }
  if (code.includes("NOT_FOUND") || code.startsWith("UNKNOWN_")) return "not_found";
  if (
    code.startsWith("INVALID_") ||
    code.endsWith("_INVALID") ||
    code.startsWith("TOO_") ||
    code.includes("EXCEEDS") ||
    code.includes("REQUIRED")
  ) {
    return "invalid";
  }
  if (code.includes("AUTH") || code.includes("TOKEN")) return "auth";
  return null;
}

export function classifyFluxerError(error: unknown): FluxerFailure {
  const shape = asRecord(error);
  const status = shape ? numeric(shape.statusCode) ?? numeric(shape.status) : null;
  const code = shape ? stringValue(shape.code) : null;
  const retryAfterMs = retryDelayMs(shape);
  const explicitRetryable = shape?.isRetryable === true;

  let kind: FluxerFailureKind;
  if (status === 429) {
    kind = "rate_limited";
  } else if (status === 401) {
    kind = "auth";
  } else if (status === 403) {
    kind = "forbidden";
  } else if (status === 404) {
    kind = "not_found";
  } else if (status !== null && status >= 500) {
    kind = "server";
  } else if (status !== null && status >= 400) {
    kind = "invalid";
  } else if (isNetworkError(shape, code)) {
    kind = "network";
  } else {
    kind = kindFromCode(code) ?? "unknown";
  }

  const retryable =
    explicitRetryable || kind === "rate_limited" || kind === "server" || kind === "network";

  return { kind, status, code, retryable, retryAfterMs };
}

/** A short, lowercase reply that names the action without echoing server errors. */
export function failureReply(error: unknown, action: string): string {
  const failure = classifyFluxerError(error);
  const what = action.trim().replace(/[.!]+$/, "");

  switch (failure.kind) {
    case "rate_limited": {
      const seconds =
        failure.retryAfterMs !== null ? Math.max(1, Math.ceil(failure.retryAfterMs / 1000)) : null;
      const wait = seconds !== null ? `try again in about ${seconds}s.` : "try again in a few seconds.";
      return `fluxer is rate limiting me, so i can't ${what} right now. ${wait}`;
    }
    case "forbidden":
      return `i don't have permission to ${what}.`;
    case "not_found":
      return `i couldn't find what i need to ${what}.`;
    case "invalid":
      return `fluxer rejected that request, so i couldn't ${what}.`;
    case "auth":
      return `my fluxer login is having trouble, so i can't ${what} right now.`;
    case "server":
      return `fluxer is having trouble right now, so i couldn't ${what}. try again in a moment.`;
    case "network":
      return `i can't reach fluxer right now, so i couldn't ${what}. try again in a moment.`;
    default:
      return `something went wrong and i couldn't ${what}.`;
  }
}

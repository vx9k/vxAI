export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

/** Simple sliding-window per-key rate limiter. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
  ) {}

  check(key: string, now = Date.now()): RateLimitResult {
    if (this.limit <= 0) return { allowed: true, retryAfterMs: 0 };

    const cutoff = now - this.windowMs;
    const existing = this.hits.get(key) ?? [];
    const recent = existing.filter((timestamp) => timestamp > cutoff);

    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      const oldest = recent[0] ?? now;
      return { allowed: false, retryAfterMs: Math.max(0, oldest + this.windowMs - now) };
    }

    recent.push(now);
    this.hits.set(key, recent);
    this.prune(now);
    return { allowed: true, retryAfterMs: 0 };
  }

  private prune(now: number): void {
    // Keep memory bounded when many users talk to the bot.
    if (this.hits.size < 10_000) return;
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.hits) {
      if (!timestamps.some((timestamp) => timestamp > cutoff)) {
        this.hits.delete(key);
      }
    }
  }
}

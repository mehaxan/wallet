import { ApiError } from '../common/http';

/**
 * Small in-memory sliding-window limiter for sign-in style endpoints
 * (FR-SEC-6). Per process, which is fine for a single API instance; account
 * lockout is stored in the database and survives restarts.
 */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly limit: number, private readonly windowMs: number) {}

  check(key: string): void {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.limit) {
      const retry = Math.ceil((this.windowMs - (now - list[0])) / 1000);
      throw new ApiError(429, 'rate_limited', `Too many attempts. Try again in ${retry} seconds.`, { retryAfterSeconds: retry });
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 10_000) this.prune(now);
  }

  reset(key: string): void {
    this.hits.delete(key);
  }

  private prune(now: number): void {
    for (const [k, v] of this.hits) if (!v.some((t) => now - t < this.windowMs)) this.hits.delete(k);
  }
}

/** 20 sign-in requests per IP per 5 minutes. */
export const authLimiter = new RateLimiter(20, 5 * 60_000);
export const ACCOUNT_LOCK_AFTER = 10;
export const ACCOUNT_LOCK_MINUTES = 15;

/**
 * Rate limiter ușor în memorie (sliding window simplificat) cu limită pe numărul de bucket-uri
 * pentru protecție împotriva epuizării memoriei.
 */
export class RateLimiter {
  /**
   * @param {{ windowMs?: number, maxRequests?: number, maxBuckets?: number }} [opts]
   */
  constructor(opts = {}) {
    this.windowMs = opts.windowMs ?? 60_000;
    this.maxRequests = opts.maxRequests ?? 60;
    this.maxBuckets = opts.maxBuckets ?? 10_000;
    /** @type {Map<string, { count: number, resetAt: number }>} */
    this.buckets = new Map();
  }

  /**
   * Verifică și incrementează contorul pentru cheia clientului.
   * @param {string} key
   * @returns {{ allowed: boolean, remaining: number, retryAfterSec: number }}
   */
  check(key) {
    const now = Date.now();
    const existing = this.buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      if (this.buckets.size >= this.maxBuckets) {
        this.prune(now);
      }
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSec: 0,
      };
    }

    if (existing.count >= this.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSec: 0,
    };
  }

  /**
   * @param {number} now
   */
  prune(now) {
    for (const [k, v] of this.buckets) {
      if (v.resetAt <= now) this.buckets.delete(k);
    }
    while (this.buckets.size >= this.maxBuckets) {
      const first = this.buckets.keys().next().value;
      if (!first) break;
      this.buckets.delete(first);
    }
  }
}

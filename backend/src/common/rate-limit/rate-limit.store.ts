import { Injectable } from '@nestjs/common';

import { RateLimitResult, RateLimitStore } from './rate-limit.constants';

interface Bucket {
  count: number;
  resetAt: number;
}

export const RATE_LIMIT_MAX_BUCKETS = 100_000;
export const RATE_LIMIT_CLEANUP_BATCH_SIZE = 256;
const CLEANUP_INTERVAL_OPERATIONS = 256;

@Injectable()
export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, Bucket>();
  private operationsSinceCleanup = 0;
  private cleanupIterator?: Iterator<[string, Bucket]>;

  async consume(
    opaqueKey: string,
    limit: number,
    windowMs: number,
  ): Promise<RateLimitResult> {
    const now = Date.now();
    this.cleanupExpired(now);

    let bucket = this.buckets.get(opaqueKey);
    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && this.buckets.size >= RATE_LIMIT_MAX_BUCKETS) {
        return { allowed: false, retryAfterSeconds: 60 };
      }

      bucket = { count: 0, resetAt: now + windowMs };
      this.buckets.set(opaqueKey, bucket);
    }

    if (bucket.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((bucket.resetAt - now) / 1000),
        ),
      };
    }

    bucket.count += 1;
    return {
      allowed: true,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  private cleanupExpired(now: number) {
    this.operationsSinceCleanup += 1;
    if (this.operationsSinceCleanup < CLEANUP_INTERVAL_OPERATIONS) {
      return;
    }

    this.operationsSinceCleanup = 0;
    this.cleanupIterator ??= this.buckets.entries();
    for (
      let scanned = 0;
      scanned < RATE_LIMIT_CLEANUP_BATCH_SIZE;
      scanned += 1
    ) {
      const next = this.cleanupIterator.next();
      if (next.done) {
        this.cleanupIterator = undefined;
        break;
      }

      const [key, bucket] = next.value;
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}

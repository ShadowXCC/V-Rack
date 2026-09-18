import "server-only";

/**
 * In-process rate limiting for the login endpoint.
 *
 * A single-tenant self-hosted app runs as one process, so an in-memory bucket
 * is the right tool: no Redis to deploy, no table to vacuum. It is paired with
 * a persistent per-user lockout in the users table, which is what actually
 * survives a restart — this layer only blunts a burst.
 */

interface Bucket {
  tokens: number;
  updatedAt: number;
}

const buckets = new Map<string, Bucket>();

const CAPACITY = 8;
const REFILL_PER_MS = CAPACITY / (15 * 60 * 1000); // full refill in 15 minutes

/** Stops the map growing without bound on a publicly reachable instance. */
function evictStale(now: number): void {
  if (buckets.size < 5000) return;
  for (const [key, bucket] of buckets) {
    if (now - bucket.updatedAt > 60 * 60 * 1000) buckets.delete(key);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until at least one more attempt is available. */
  retryAfterSeconds: number;
}

export function consumeAttempt(key: string, cost = 1): RateLimitResult {
  const now = Date.now();
  evictStale(now);

  const bucket = buckets.get(key) ?? { tokens: CAPACITY, updatedAt: now };
  const refill = (now - bucket.updatedAt) * REFILL_PER_MS;
  bucket.tokens = Math.min(CAPACITY, bucket.tokens + refill);
  bucket.updatedAt = now;

  if (bucket.tokens < cost) {
    buckets.set(key, bucket);
    const needed = cost - bucket.tokens;
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(needed / REFILL_PER_MS / 1000),
    };
  }

  bucket.tokens -= cost;
  buckets.set(key, bucket);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetAttempts(key: string): void {
  buckets.delete(key);
}

/* -------------------------------------------------------------------------- */
/* Persistent lockout                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Escalating lockout applied to the account itself, so an attacker rotating
 * source addresses still runs into a wall.
 */
export function lockoutFor(failedAttempts: number): number | null {
  if (failedAttempts < 5) return null;
  const over = failedAttempts - 4;
  const minutes = Math.min(60, 2 ** Math.min(over, 5));
  return minutes * 60 * 1000;
}

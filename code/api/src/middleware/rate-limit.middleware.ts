import { MiddlewareHandler } from "hono";
import { getClientIp } from "./auth.middleware.js";

/**
 * Minimal in-memory fixed-window rate limiter for unauthenticated endpoints
 * (F-API-101). Per-account lockout only throttles a single account; this throttles
 * per IP so password-spraying across many accounts and token-guessing are bounded.
 *
 * Single-instance only (state is process-local). Behind multiple replicas a shared
 * store (Redis) would be required — acceptable for the current single-container VPS
 * target. Disabled under NODE_ENV=test so suites can exercise the lockout logic.
 */
interface Bucket {
  count: number;
  resetAt: number;
}

export function rateLimit(opts: { windowMs: number; max: number }): MiddlewareHandler {
  const buckets = new Map<string, Bucket>();

  return async (c, next) => {
    if (process.env.NODE_ENV === "test") return next();

    const now = Date.now();
    const ip = getClientIp(c) ?? "unknown";
    // Each rateLimit() call has its own buckets, one per route, so the client IP is the key.
    // The concrete path would give every guessed /invite/:token its own bucket.
    const key = ip;

    // Opportunistic sweep so the map cannot grow unbounded.
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    }

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + opts.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count++;

    if (bucket.count > opts.max) {
      c.header("Retry-After", String(Math.ceil((bucket.resetAt - now) / 1000)));
      return c.json({ error: "Too many requests. Please try again later." }, 429);
    }
    return next();
  };
}

import { isIP } from "node:net";
import { MiddlewareHandler } from "hono";
import { getClientIp } from "./auth.middleware.js";

/**
 * Minimal in-memory fixed-window rate limiter for unauthenticated endpoints
 * (F-API-101, REQ-AUTH-026/-027). Per-account lockout only throttles a single account; this
 * throttles per IP so password-spraying across many accounts and token-guessing are bounded.
 *
 * Single-instance only (state is process-local). Behind multiple replicas a shared
 * store (Redis) would be required — acceptable for the current single-container VPS
 * target. Disabled under NODE_ENV=test so suites can exercise the lockout logic.
 */
interface Bucket {
  count: number;
  resetAt: number;
}

/** Client counters per route before further clients share the overflow counter (REQ-AUTH-028). */
export const RATE_LIMIT_MAX_CLIENTS = 10_000;

/** Expands an IPv6 address to its eight 16-bit groups (lowercase, no zone id). */
function ipv6Groups(address: string): string[] {
  let ip = address.split("%")[0].toLowerCase();
  // Embedded IPv4 tail (e.g. 64:ff9b::192.0.2.1) → two hex groups.
  const v4 = ip.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const [a, b, c, d] = v4[1].split(".").map(Number);
    ip =
      ip.slice(0, -v4[1].length) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = ip.includes("::") ? ip.split("::") : [ip, undefined];
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === undefined ? [] : Array(8 - left.length - right.length).fill("0");
  return [...left, ...fill, ...right].map((g) => g.replace(/^0+(?=.)/, ""));
}

/**
 * Counting key for a client IP (INV-AUTH-028): an IPv6 address stands for its /64 prefix,
 * an IPv4-mapped IPv6 address for its IPv4 address. The audit log keeps the full address.
 */
export function rateLimitKey(ip: string): string {
  const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped && isIP(mapped[1]) === 4) return mapped[1];
  if (isIP(ip.split("%")[0]) === 6) return `${ipv6Groups(ip).slice(0, 4).join(":")}::/64`;
  return ip;
}

export function rateLimit(opts: {
  windowMs: number;
  max: number;
  maxClients?: number;
}): MiddlewareHandler {
  const maxClients = opts.maxClients ?? RATE_LIMIT_MAX_CLIENTS;
  const buckets = new Map<string, Bucket>();
  // Shared by every client that finds the limiter full (REQ-AUTH-028). Evicting the oldest
  // counter instead would let an attacker reset other clients' counters.
  let overflow: Bucket | undefined;

  const fresh = (now: number): Bucket => ({ count: 0, resetAt: now + opts.windowMs });

  return async (c, next) => {
    if (process.env.NODE_ENV === "test") return next();

    const now = Date.now();
    // Each rateLimit() call has its own buckets, one per route, so the client is the key.
    // The concrete path would give every guessed /invite/:token its own bucket.
    const key = rateLimitKey(getClientIp(c) ?? "unknown");

    let bucket = buckets.get(key);
    if (!bucket) {
      if (buckets.size >= maxClients) {
        for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
      }
      if (buckets.size < maxClients) {
        bucket = fresh(now);
        buckets.set(key, bucket);
      } else {
        if (!overflow || overflow.resetAt <= now) overflow = fresh(now);
        bucket = overflow;
      }
    } else if (bucket.resetAt <= now) {
      bucket.count = 0;
      bucket.resetAt = now + opts.windowMs;
    }
    bucket.count++;

    if (bucket.count > opts.max) {
      c.header("Retry-After", String(Math.ceil((bucket.resetAt - now) / 1000)));
      return c.json({ error: "Too many requests. Please try again later." }, 429);
    }
    return next();
  };
}

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../index.js";

/**
 * REQ-AUTH-026/-027 (PR-138): the per-IP limits of the real auth routes. They lock in the
 * values from routes/auth.ts; the limiter itself is tested in rate-limit.middleware.test.ts.
 * The limiter is off under NODE_ENV=test, so these tests switch to development per request.
 * Each test uses its own client IP, so the routes' module-level counters do not interfere.
 */
describe("per-IP limits of the auth routes", () => {
  let previousEnv: string | undefined;
  beforeEach(() => {
    previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
  });
  afterEach(() => {
    process.env.NODE_ENV = previousEnv;
  });

  const from = (ip: string) => ({ incoming: { socket: { remoteAddress: ip } } });

  async function statuses(path: (i: number) => string, body: object, ip: string, n: number) {
    const out: number[] = [];
    let retryAfter: string | null = null;
    for (let i = 0; i < n; i++) {
      const res = await app.request(
        path(i),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        from(ip),
      );
      out.push(res.status);
      retryAfter = res.headers.get("Retry-After");
    }
    return Object.assign(out, { retryAfter });
  }

  it("REQ-AUTH-026: login accepts 20 requests per IP, the 21st is 429", async () => {
    const s = await statuses(
      () => "/api/v1/auth/login",
      { email: "nobody-req-auth-026@test.local", password: "WrongPassword123!" },
      "198.51.100.26",
      21,
    );
    expect(s.slice(0, 20).every((code) => code !== 429)).toBe(true);
    expect(s[20]).toBe(429);
    // 15-minute window: the 429 asks to wait at most 900 s.
    expect(Number(s.retryAfter)).toBeGreaterThan(840);
    expect(Number(s.retryAfter)).toBeLessThanOrEqual(900);
  });

  it.each(["invite", "reset"])(
    "REQ-AUTH-027: %s accepts 15 requests per IP across tokens, the 16th is 429",
    async (kind) => {
      const s = await statuses(
        (i) => `/api/v1/auth/${kind}/guess-${i}`,
        { password: "SomePassword123!" },
        kind === "invite" ? "198.51.100.27" : "198.51.100.28",
        16,
      );
      expect(s.slice(0, 15).every((code) => code !== 429)).toBe(true);
      expect(s[15]).toBe(429);
      expect(Number(s.retryAfter)).toBeGreaterThan(840);
      expect(Number(s.retryAfter)).toBeLessThanOrEqual(900);
    },
  );
});

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Hono } from "hono";
import { rateLimit, RATE_LIMIT_MAX_CLIENTS } from "./rate-limit.middleware.js";

// The limit counts attempts per client on one route. For routes with a token in the path
// (/invite/:token, /reset/:token) every guessed token must count toward the same limit,
// not open a fresh bucket each.
describe("rateLimit", () => {
  let previousEnv: string | undefined;
  beforeEach(() => {
    previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development"; // the limiter is off under "test"
  });
  afterEach(() => {
    process.env.NODE_ENV = previousEnv;
  });

  function appWithLimit(max: number) {
    const app = new Hono();
    app.post("/invite/:token", rateLimit({ windowMs: 60_000, max }), (c) => c.text("ok"));
    return app;
  }

  it("counts different tokens in the path toward one limit", async () => {
    const app = appWithLimit(3);
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await app.request(`/invite/token-${i}`, { method: "POST" })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  // The client IP comes from the socket here (TRUST_PROXY unset); Hono passes the third
  // argument of app.request() as c.env.
  function from(ip: string) {
    return { incoming: { socket: { remoteAddress: ip } } };
  }

  function loginApp(opts: { max: number; maxClients?: number; windowMs?: number }) {
    let reached = 0;
    const app = new Hono();
    app.post("/login", rateLimit({ windowMs: opts.windowMs ?? 60_000, ...opts }), (c) => {
      reached++;
      return c.text("ok");
    });
    return { app, reached: () => reached };
  }

  const post = (app: Hono, ip: string) => app.request("/login", { method: "POST" }, from(ip));

  it("INV-AUTH-029: over the limit is 429 with Retry-After and never reaches the handler", async () => {
    const { app, reached } = loginApp({ max: 2 });
    expect((await post(app, "203.0.113.7")).status).toBe(200);
    expect((await post(app, "203.0.113.7")).status).toBe(200);
    const over = await post(app, "203.0.113.7");
    expect(over.status).toBe(429);
    expect(Number(over.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(reached()).toBe(2);
    // Another IP has its own counter.
    expect((await post(app, "198.51.100.1")).status).toBe(200);
  });

  it("INV-AUTH-028: IPv6 addresses of one /64 share a counter, another /64 does not", async () => {
    const { app } = loginApp({ max: 2 });
    expect((await post(app, "2001:db8:1:2::1")).status).toBe(200);
    expect((await post(app, "2001:db8:1:2:aaaa:bbbb:cccc:dddd")).status).toBe(200);
    expect((await post(app, "2001:db8:1:2::ffff")).status).toBe(429);
    expect((await post(app, "2001:db8:1:3::1")).status).toBe(200);
  });

  it("INV-AUTH-028: an IPv4-mapped IPv6 address counts as its IPv4 address", async () => {
    const { app } = loginApp({ max: 1 });
    expect((await post(app, "::ffff:203.0.113.7")).status).toBe(200);
    expect((await post(app, "203.0.113.7")).status).toBe(429);
  });

  it("INV-AUTH-028: compressed and expanded forms of one /64 are the same client", async () => {
    const { app } = loginApp({ max: 1 });
    expect((await post(app, "2001:db8::1")).status).toBe(200);
    expect((await post(app, "2001:0db8:0000:0000:0000:0000:0000:0002")).status).toBe(429);
  });

  it("REQ-AUTH-028: limits the number of clients to 10 000 by default", async () => {
    expect(RATE_LIMIT_MAX_CLIENTS).toBe(10_000);
    // No maxClients given, as on the real routes: the 10 001st client lands in the overflow
    // counter, so the 10 002nd client is already over the shared limit of 1.
    const { app } = loginApp({ max: 1 });
    for (let i = 0; i < RATE_LIMIT_MAX_CLIENTS; i++) {
      const ip = `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`;
      expect((await post(app, ip)).status).toBe(200);
    }
    expect((await post(app, "192.0.2.1")).status).toBe(200);
    expect((await post(app, "192.0.2.2")).status).toBe(429);
  }, 30_000);

  describe("REQ-AUTH-026/-027: fixed window per client", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("INV-AUTH-029: Retry-After is the seconds until the window ends, and the window resets at its end", async () => {
      vi.useFakeTimers();
      const t0 = new Date("2026-12-04T10:00:00Z").getTime();
      vi.setSystemTime(t0);
      const { app } = loginApp({ max: 1, windowMs: 60_000 });

      expect((await post(app, "203.0.113.9")).status).toBe(200);
      vi.setSystemTime(t0 + 10_000);
      const over = await post(app, "203.0.113.9");
      expect(over.status).toBe(429);
      expect(over.headers.get("Retry-After")).toBe("50");

      vi.setSystemTime(t0 + 60_000); // exactly the end of the window
      expect((await post(app, "203.0.113.9")).status).toBe(200);
      expect((await post(app, "203.0.113.9")).status).toBe(429);
    });
  });

  describe("REQ-AUTH-028: a full limiter sends further clients to one overflow counter", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("shares the route limit among further clients and frees a slot once a window expires", async () => {
      vi.useFakeTimers();
      const t0 = new Date("2026-12-04T10:00:00Z").getTime();
      vi.setSystemTime(t0);
      const { app } = loginApp({ max: 2, maxClients: 2, windowMs: 60_000 });

      expect((await post(app, "192.0.2.1")).status).toBe(200); // A, window until t0+60s
      vi.setSystemTime(t0 + 30_000);
      expect((await post(app, "192.0.2.2")).status).toBe(200); // B, window until t0+90s

      vi.setSystemTime(t0 + 31_000); // full: C, D, E share the overflow counter (until t0+91s)
      expect((await post(app, "192.0.2.3")).status).toBe(200);
      expect((await post(app, "192.0.2.4")).status).toBe(200);
      expect((await post(app, "192.0.2.5")).status).toBe(429);

      vi.setSystemTime(t0 + 61_000); // A expired and is removed: F gets its own counter
      expect((await post(app, "192.0.2.6")).status).toBe(200);
      // Full again (B, F): G lands in the still running, exhausted overflow counter.
      expect((await post(app, "192.0.2.7")).status).toBe(429);
    });

    it("starts the overflow window with its first request and ends it after windowMs", async () => {
      vi.useFakeTimers();
      const t0 = new Date("2026-12-04T10:00:00Z").getTime();
      vi.setSystemTime(t0);
      const { app } = loginApp({ max: 1, maxClients: 1, windowMs: 60_000 });

      expect((await post(app, "192.0.2.1")).status).toBe(200); // A fills the limiter
      vi.setSystemTime(t0 + 1_000);
      expect((await post(app, "192.0.2.2")).status).toBe(200); // B opens the overflow window
      const over = await post(app, "192.0.2.3");
      expect(over.status).toBe(429);
      expect(over.headers.get("Retry-After")).toBe("60");

      vi.setSystemTime(t0 + 60_000); // A's window restarts, so the limiter stays full
      expect((await post(app, "192.0.2.1")).status).toBe(200);
      vi.setSystemTime(t0 + 61_000); // the overflow window has ended
      expect((await post(app, "192.0.2.4")).status).toBe(200);
    });
  });
});

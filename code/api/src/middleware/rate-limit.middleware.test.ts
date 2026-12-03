import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Hono } from "hono";
import { rateLimit } from "./rate-limit.middleware.js";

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
});

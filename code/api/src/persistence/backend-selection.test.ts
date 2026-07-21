import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

/**
 * F-API-138 / INV-DB-001 — backend selection precedence: DATABASE_URL (Postgres)
 * takes priority over DATABASE_PATH (SQLite). Verified via module isolation so
 * each case observes a fresh `backend` computed at import time. No real connection
 * is opened (the pg Pool / libSQL client are lazy).
 */

const origUrl = process.env.DATABASE_URL;
const origPath = process.env.DATABASE_PATH;

describe("Backend selection (INV-DB-001)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    if (origUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = origUrl;
    if (origPath === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = origPath;
  });

  it("selects postgres when DATABASE_URL is set (even if DATABASE_PATH is also set)", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/thentest";
    process.env.DATABASE_PATH = "./data/should-be-ignored.db";
    const mod = await import("./db.js");
    expect(mod.backend).toBe("postgres");
  });

  it("selects sqlite when DATABASE_URL is absent", async () => {
    delete process.env.DATABASE_URL;
    process.env.DATABASE_PATH = "./data/selection-test.db";
    const mod = await import("./db.js");
    expect(mod.backend).toBe("sqlite");
  });
});

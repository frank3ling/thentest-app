import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

/**
 * F-API-138 / INV-DB-001 — database file selection: DATABASE_PATH, otherwise
 * ./data/invariants.db. Verified via module isolation so each case observes a
 * fresh `databasePath` computed at import time.
 */

const origPath = process.env.DATABASE_PATH;

describe("Database file selection (INV-DB-001)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    if (origPath === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = origPath;
  });

  it("uses DATABASE_PATH when set", async () => {
    process.env.DATABASE_PATH = "./data/selection-test.db";
    const mod = await import("./db.js");
    expect(mod.databasePath).toBe("./data/selection-test.db");
  });

  it("falls back to ./data/invariants.db when DATABASE_PATH is absent", async () => {
    delete process.env.DATABASE_PATH;
    const mod = await import("./db.js");
    expect(mod.databasePath).toBe("./data/invariants.db");
  });
});

import { describe, it, expect, vi, afterEach } from "vitest";

/**
 * INV-DB-006 — GET /api/v1/health reflects database reachability: 200 "ok"
 * when the liveness query answers, 503 with a non-"ok" status when it fails.
 */

const state = vi.hoisted(() => ({ unreachable: false }));

vi.mock("./db.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./db.js")>();
  return {
    ...actual,
    ping: async () => {
      if (state.unreachable) throw new Error("database unreachable (simulated)");
      return actual.ping();
    },
  };
});

const { app } = await import("../index.js");

describe("Health reflects database reachability (INV-DB-006)", () => {
  afterEach(() => {
    state.unreachable = false;
  });

  it("reports 200 and status ok when the database answers", async () => {
    const res = await app.request("/api/v1/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");
  });

  it("reports 503 and a non-ok status when the database is unreachable", async () => {
    state.unreachable = true;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await app.request("/api/v1/health");
    expect(res.status).toBe(503);
    const body = (await res.json()) as { status: string };
    expect(body.status).not.toBe("ok");
    errorSpy.mockRestore();
  });
});

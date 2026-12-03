import { describe, it, expect, vi, afterEach } from "vitest";

// An unexpected error (not an AppError: a database or driver failure) must not reach the client
// with its own message — same rule as handleRouteError and F-API-113 for login. Known AppErrors
// keep their status and message.
vi.mock("../services/auth.utils.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/auth.utils.js")>();
  return { ...actual, verifySystemToken: vi.fn(actual.verifySystemToken) };
});

import { app } from "../index.js";
import { authService } from "../services/auth.service.js";
import { verifySystemToken } from "../services/auth.utils.js";

const SECRET = "SQLITE_IOERR: disk I/O error at /data/thentest.db";

function silenceErrorLog() {
  vi.spyOn(console, "error").mockImplementation(() => {});
}

async function expectGeneric(res: Response) {
  expect(res.status).toBe(500);
  const text = await res.text();
  expect(text).not.toContain("SQLITE");
  expect(text).not.toContain("/data/");
}

describe("unexpected errors stay generic", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["GET", "/api/v1/auth/invite/sometoken", "getInvite"],
    ["POST", "/api/v1/auth/invite/sometoken", "redeemInvite"],
    ["GET", "/api/v1/auth/reset/sometoken", "getReset"],
    ["POST", "/api/v1/auth/reset/sometoken", "redeemReset"],
  ] as const)("%s %s: 500 without the internal message", async (method, path, fn) => {
    silenceErrorLog();
    vi.spyOn(authService, fn).mockRejectedValue(new Error(SECRET));
    const res = await app.request(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body:
        method === "POST"
          ? JSON.stringify({ email: "x@test.local", password: "LongEnoughPassword123!" })
          : undefined,
    });
    await expectGeneric(res);
  });

  it("known AppErrors keep status and message (invite expired → 410)", async () => {
    const { AppError } = await import("../errors.js");
    vi.spyOn(authService, "getInvite").mockRejectedValue(new AppError("Invite expired", 410));
    const res = await app.request("/api/v1/auth/invite/sometoken");
    expect(res.status).toBe(410);
    expect(((await res.json()) as { error: string }).error).toBe("Invite expired");
  });

  it("MCP token check: 500 without the internal message", async () => {
    silenceErrorLog();
    vi.mocked(verifySystemToken).mockRejectedValueOnce(new Error(SECRET));
    const res = await app.request("/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer tt_whatever", "Content-Type": "application/json" },
      body: "{}",
    });
    await expectGeneric(res);
  });

  it("REST token check: 500 without the internal message", async () => {
    silenceErrorLog();
    vi.mocked(verifySystemToken).mockRejectedValueOnce(new Error(SECRET));
    const res = await app.request("/api/v1/invariants", {
      headers: { Authorization: "Bearer tt_whatever" },
    });
    await expectGeneric(res);
  });

  it("REST token check: an invalid token is still 401", async () => {
    const res = await app.request("/api/v1/invariants", {
      headers: { Authorization: "Bearer tt_invalid" },
    });
    expect(res.status).toBe(401);
  });

  it("MCP token check: an invalid token is still 401 with its message", async () => {
    const res = await app.request("/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer tt_invalid", "Content-Type": "application/json" },
      body: "{}",
    });
    expect(res.status).toBe(401);
  });
});

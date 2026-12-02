import { describe, it, expect, vi, afterEach } from "vitest";
import { app } from "../index.js";

// INV-AUTH-018 / REQ-AUTH-024 (PR-133): invite and reset token values never reach the request log.
// The test drives the real app and captures everything written as a log line, whichever sink the
// logger uses (console.log or stdout).
function captureLog() {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  });
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    lines.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString());
    return true;
  });
  return lines;
}

describe("request log redaction (INV-AUTH-018, REQ-AUTH-024)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["GET", "/api/v1/auth/reset/abc123resettoken", "/api/v1/auth/reset/[redacted]"],
    ["POST", "/api/v1/auth/reset/abc123resettoken", "/api/v1/auth/reset/[redacted]"],
    ["GET", "/api/v1/auth/invite/xyz789invitetoken", "/api/v1/auth/invite/[redacted]"],
    ["POST", "/api/v1/auth/invite/xyz789invitetoken", "/api/v1/auth/invite/[redacted]"],
    ["GET", "/reset/abc123resettoken", "/reset/[redacted]"],
    ["GET", "/invite/xyz789invitetoken", "/invite/[redacted]"],
  ])("%s %s is logged without the token", async (method, path, expected) => {
    const lines = captureLog();
    await app.request(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "POST" ? JSON.stringify({}) : undefined,
    });
    vi.restoreAllMocks();

    const log = lines.join("\n");
    expect(log).toContain(expected);
    expect(log).not.toContain("abc123resettoken");
    expect(log).not.toContain("xyz789invitetoken");
  });

  it("keeps other paths unchanged", async () => {
    const lines = captureLog();
    await app.request("/api/v1/health");
    vi.restoreAllMocks();
    expect(lines.join("\n")).toContain("GET /api/v1/health");
  });
});

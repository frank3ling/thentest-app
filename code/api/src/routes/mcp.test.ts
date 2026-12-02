import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { systemTokens, users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes, createHash } from "crypto";

describe("MCP Endpoint Integration Tests", () => {
  let validToken: string;
  let otherToken: string;

  beforeAll(async () => {
    // Seed initial admin user if not present (required by services)
    const existingUsers = await db.select().from(users).limit(1);
    let adminId = existingUsers[0]?.id;
    if (!adminId) {
      adminId = randomBytes(16).toString("hex");
      const hash = await argon2.hash("Password123!");
      await db.insert(users).values({
        id: adminId,
        email: "admin-mcp-routes@test.local",
        passwordHash: hash,
        role: "admin",
        status: "active",
        failedLoginAttempts: 0,
        isInitialAdmin: true,
        createdAt: new Date().toISOString(),
      });
    }

    // Generate a valid system token
    validToken = "sys_" + randomBytes(16).toString("hex");
    const tokenHash = createHash("sha256").update(validToken).digest("hex");
    await db.insert(systemTokens).values({
      id: randomBytes(16).toString("hex"),
      name: "Test MCP Token",
      tokenHash,
      tokenSuffix: validToken.slice(-6),
      createdBy: adminId,
      createdAt: new Date().toISOString(),
    });

    otherToken = "sys_" + randomBytes(16).toString("hex");
    await db.insert(systemTokens).values({
      id: randomBytes(16).toString("hex"),
      name: "Other MCP Token",
      tokenHash: createHash("sha256").update(otherToken).digest("hex"),
      tokenSuffix: otherToken.slice(-6),
      createdBy: adminId,
      createdAt: new Date().toISOString(),
    });
  });

  it("should return 401 when Authorization header is missing", async () => {
    const res = await app.request("/mcp", {
      method: "GET",
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.error).toBe("Authentication required");
  });

  it("should return 401 when token is invalid", async () => {
    const res = await app.request("/mcp", {
      method: "GET",
      headers: {
        Authorization: "Bearer invalid-mcp-token",
      },
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.error).toBe("Invalid token");
  });

  it("should return 400 Bad Request on GET /mcp with valid token", async () => {
    const res = await app.request("/mcp", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${validToken}`,
      },
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error).toContain("No active session");
  });

  it("should return 406 Not Acceptable on POST /mcp with empty body", async () => {
    const res = await app.request("/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${validToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(406);
  });

  // INV-MCP-001, F-API-163 — Streamable HTTP: a request carrying an unknown or
  // terminated Mcp-Session-Id gets 404, so the client knows to re-initialize.
  it("should return 404 for an unknown Mcp-Session-Id (INV-MCP-001)", async () => {
    const res = await app.request("/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${validToken}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "Mcp-Session-Id": "00000000-0000-0000-0000-000000000000",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(res.status).toBe(404);
  });

  // F-API-181: pins the session handling (F-API-106) before the handler is split up.
  describe("sessions", () => {
    const rpc = (token: string, body: object, sessionId?: string) =>
      app.request("/mcp", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2025-06-18",
          ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
        },
        body: JSON.stringify(body),
      });

    async function initialize(token: string): Promise<string> {
      const res = await rpc(token, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "test", version: "1" },
        },
      });
      expect(res.status).toBe(200);
      await res.text();
      const sessionId = res.headers.get("mcp-session-id");
      expect(sessionId).toBeTruthy();
      return sessionId as string;
    }

    it("initialize opens a session the same token can reuse", async () => {
      const sessionId = await initialize(validToken);
      const res = await rpc(validToken, { jsonrpc: "2.0", id: 2, method: "tools/list" }, sessionId);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("list_invariants");
    });

    it("another token cannot use the session (F-API-106)", async () => {
      const sessionId = await initialize(validToken);
      const res = await rpc(otherToken, { jsonrpc: "2.0", id: 2, method: "tools/list" }, sessionId);
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: string }).error).toBe(
        "Session does not belong to this token",
      );
    });

    it("an aborted request with another token's session id does not end that session (F-API-106)", async () => {
      const sessionId = await initialize(validToken);
      const controller = new AbortController();
      const res = await app.request("/mcp", {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${otherToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2025-06-18",
          "Mcp-Session-Id": sessionId,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      });
      expect(res.status).toBe(403);
      controller.abort();

      const own = await rpc(validToken, { jsonrpc: "2.0", id: 3, method: "tools/list" }, sessionId);
      expect(own.status).toBe(200);
    });
  });
});

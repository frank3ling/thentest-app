import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { systemTokens, users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes, createHash } from "crypto";

describe("MCP Endpoint Integration Tests", () => {
  let validToken: string;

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
});

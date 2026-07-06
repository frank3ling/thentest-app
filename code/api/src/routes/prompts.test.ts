import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { systemTokens, users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes, createHash } from "crypto";

describe("Prompts Endpoint Integration Tests", () => {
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
        email: "admin-prompts-routes@test.local",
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
      name: "Test Prompts Token",
      tokenHash,
      tokenSuffix: validToken.slice(-6),
      createdBy: adminId,
      createdAt: new Date().toISOString(),
    });
  });

  it("should return 401 when Authorization header is missing", async () => {
    const res = await app.request("/api/v1/prompts/reporting_instructions", {
      method: "GET",
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.error).toBe("Authentication required");
  });

  it("should return 401 when token is invalid", async () => {
    const res = await app.request("/api/v1/prompts/reporting_instructions", {
      method: "GET",
      headers: {
        Authorization: "Bearer invalid-token",
      },
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.error).toBe("Invalid token");
  });

  it("should return 200 and the prompt content when valid token is provided", async () => {
    const res = await app.request("/api/v1/prompts/reporting_instructions", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${validToken}`,
      },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.name).toBe("reporting_instructions");
    expect(body.content).toBeTypeOf("string");
    expect(body.content.length).toBeGreaterThan(0);
  });

  it("should return 404 when prompt does not exist", async () => {
    const res = await app.request("/api/v1/prompts/invalid_prompt", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${validToken}`,
      },
    });
    expect(res.status).toBe(404);
    const body = (await res.json()) as any;
    expect(body.error).toContain("Unknown prompt");
  });
});

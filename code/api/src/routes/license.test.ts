import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { systemTokens, users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes, createHash } from "crypto";

describe("License Endpoint Integration Tests (REQ-UI-065, INV-GATE-002)", () => {
  let validToken: string;
  const originalEnv = process.env.LICENSE_FILE_PATH;

  beforeAll(async () => {
    const existingUsers = await db.select().from(users).limit(1);
    let adminId = existingUsers[0]?.id;
    if (!adminId) {
      adminId = randomBytes(16).toString("hex");
      await db.insert(users).values({
        id: adminId,
        email: "admin-license-routes@test.local",
        passwordHash: await argon2.hash("Password123!"),
        role: "admin",
        status: "active",
        failedLoginAttempts: 0,
        isInitialAdmin: true,
        createdAt: new Date().toISOString(),
      });
    }

    validToken = "sys_" + randomBytes(16).toString("hex");
    const tokenHash = createHash("sha256").update(validToken).digest("hex");
    await db.insert(systemTokens).values({
      id: randomBytes(16).toString("hex"),
      name: "Test License Token",
      tokenHash,
      tokenSuffix: validToken.slice(-6),
      createdBy: adminId,
      createdAt: new Date().toISOString(),
    });
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.LICENSE_FILE_PATH;
    else process.env.LICENSE_FILE_PATH = originalEnv;
  });

  it("returns 401 without authentication", async () => {
    const res = await app.request("/api/v1/license", { method: "GET" });
    expect(res.status).toBe(401);
  });

  it("returns free tier with no license file configured (INV-GATE-002)", async () => {
    delete process.env.LICENSE_FILE_PATH;
    const res = await app.request("/api/v1/license", {
      method: "GET",
      headers: { Authorization: `Bearer ${validToken}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.tier).toBe("free");
  });
});

import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import { getJwtSecret } from "../services/jwt.service.js";
import * as argon2 from "argon2";
import { SignJWT } from "jose";
import { randomBytes } from "crypto";

/**
 * F-API-134 — source marking (ai vs human) is enforced server-side.
 * F-API-136 — a genuinely expired session JWT is rejected.
 */

const ADMIN_EMAIL = "source-admin@test.local";
const PASSWORD = "SourceMarkPass123!";
let cookie = "";
let adminId = "";

async function login() {
  adminId = randomBytes(16).toString("hex");
  await db.insert(users).values({
    id: adminId,
    email: ADMIN_EMAIL,
    passwordHash: await argon2.hash(PASSWORD),
    role: "admin",
    status: "active",
    failedLoginAttempts: 0,
    isInitialAdmin: true,
    createdAt: new Date().toISOString(),
  });
  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: PASSWORD }),
  });
  cookie = (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
}

const invariantBody = (extra: Record<string, unknown> = {}) => ({
  title: "Source test",
  statement: "System must do X",
  severity: "medium",
  assertion: "a",
  failureIndicator: "f",
  referenceUrl: "https://example.com/x",
  ...extra,
});

describe("Source marking & token expiry", () => {
  beforeAll(login);

  it("marks session-created invariants as human and ignores a client source override", async () => {
    const res = await app.request("/api/v1/invariants", {
      method: "POST",
      headers: { Cookie: `session=${cookie}`, "Content-Type": "application/json" },
      body: JSON.stringify(invariantBody({ source: "ai" })), // attempt to spoof
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { source: string };
    expect(body.source).toBe("human");
  });

  it("marks token-created invariants as ai regardless of the request body", async () => {
    // Admin mints a system token.
    const tokRes = await app.request("/api/v1/admin/tokens", {
      method: "POST",
      headers: { Cookie: `session=${cookie}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "ci-token" }),
    });
    expect(tokRes.status).toBe(201);
    const token = ((await tokRes.json()) as { token: string }).token;

    const res = await app.request("/api/v1/invariants", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(invariantBody({ source: "human" })), // attempt to spoof
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { source: string };
    expect(body.source).toBe("ai");
  });

  it("rejects a genuinely expired session token (F-API-136)", async () => {
    const secret = getJwtSecret();
    const expired = await new SignJWT({
      sub: adminId,
      role: "admin",
      type: "session",
      sessionVersion: 0,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt(Math.floor(Date.now() / 1000) - 60 * 60 * 24 * 8)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60) // expired 60s ago
      .sign(secret);

    const res = await app.request("/api/v1/auth/me", {
      headers: { Cookie: `session=${expired}` },
    });
    expect(res.status).toBe(401);
  });
});

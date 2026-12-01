import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users, invites, systemTokens, passwordResets } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes, randomUUID, createHash } from "crypto";
import { eq, sql } from "drizzle-orm";

/**
 * Regression tests for the self-test of 2026-12-01 (spec invariants checked in ThenTest):
 * F-API-171 (INV-AUTH-001/002), F-API-172 (INV-AUTH-005), F-API-173 (INV-AUTH-006),
 * F-API-174 (expired tokens → 401 also via the previous secret).
 */

const PASSWORD = "IntegrityTestPassword123!";
let adminCookie: string;

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

async function createUser(email: string) {
  const id = randomUUID();
  await db.insert(users).values({
    id,
    email,
    passwordHash: await argon2.hash(PASSWORD),
    role: "admin",
    status: "active",
    failedLoginAttempts: 0,
    isInitialAdmin: false,
    createdAt: new Date().toISOString(),
  });
  return id;
}

async function login(email: string) {
  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  return (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
}

const h = (cookie: string) => ({ Cookie: `session=${cookie}`, "Content-Type": "application/json" });

describe("Auth integrity (self-test 2026-12-01)", () => {
  beforeAll(async () => {
    await createUser("integrity-admin@test.local");
    adminCookie = await login("integrity-admin@test.local");
  });

  it("a bootstrap invite redeemed twice concurrently creates only one initial admin (INV-AUTH-001, INV-AUTH-002)", async () => {
    const token = randomBytes(32).toString("hex");
    await db.insert(invites).values({
      id: randomUUID(),
      email: "setup@thentest.local",
      tokenHash: sha256(token),
      createdBy: "system",
      expiresAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
      createdAt: new Date().toISOString(),
    });

    const redeem = (email: string) =>
      app.request(`/api/v1/auth/invite/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: PASSWORD, email }),
      });
    const results = await Promise.all([
      redeem("race-one@test.local"),
      redeem("race-two@test.local"),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 410]);
    const created = await db.select().from(users).where(eq(users.isInitialAdmin, true)).all();
    expect(created.filter((u) => u.email.startsWith("race-"))).toHaveLength(1);
  });

  it("locking a user invalidates sessions for good — the old cookie stays invalid after unlock (INV-AUTH-005)", async () => {
    const id = await createUser("integrity-locked@test.local");
    const cookie = await login("integrity-locked@test.local");
    expect((await app.request("/api/v1/auth/me", { headers: h(cookie) })).status).toBe(200);

    await app.request(`/api/v1/admin/users/${id}/lock`, {
      method: "PATCH",
      headers: h(adminCookie),
    });
    await app.request(`/api/v1/admin/users/${id}/unlock`, {
      method: "PATCH",
      headers: h(adminCookie),
    });

    expect((await app.request("/api/v1/auth/me", { headers: h(cookie) })).status).toBe(401);
  });

  it("deleting a user leaves no password reset pointing at the user (INV-AUTH-006)", async () => {
    const id = await createUser("integrity-reset@test.local");
    const resetRes = await app.request(`/api/v1/admin/users/${id}/reset`, {
      method: "POST",
      headers: h(adminCookie),
    });
    expect(resetRes.status).toBe(201);

    // The migrated production schema has no foreign key on password_resets (F-API-178); the
    // test DB is pushed from schema.ts with one. Switch enforcement off so the cascade cannot
    // hide a missing cleanup.
    await db.run(sql`PRAGMA foreign_keys = OFF`);
    try {
      const delRes = await app.request(`/api/v1/admin/users/${id}`, {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(delRes.status).toBe(200);
    } finally {
      await db.run(sql`PRAGMA foreign_keys = ON`);
    }

    const left = await db.select().from(passwordResets).where(eq(passwordResets.userId, id)).all();
    expect(left).toHaveLength(0);
  });

  it("an expired system token does not authenticate via its previous secret either (F-API-174)", async () => {
    const createRes = await app.request("/api/v1/admin/tokens", {
      method: "POST",
      headers: h(adminCookie),
      body: JSON.stringify({ name: "expired-then-rotated" }),
    });
    const { id, token: oldToken } = (await createRes.json()) as { id: string; token: string };
    await app.request(`/api/v1/admin/tokens/${id}/rotate`, {
      method: "POST",
      headers: h(adminCookie),
    });
    await db
      .update(systemTokens)
      .set({ expiresAt: new Date(Date.now() - 86_400_000).toISOString() })
      .where(eq(systemTokens.id, id));

    const res = await app.request("/api/v1/invariants", {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    expect(res.status).toBe(401);
  });
});

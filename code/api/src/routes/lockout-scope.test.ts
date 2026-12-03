import { describe, it, expect } from "vitest";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";

// auth.md § Rate Limiting: after 10 failed logins the account is locked for 15 minutes
// (INV-AUTH-004). INV-AUTH-016 (tokens stop while the creator is locked) is the admin lock
// (Scenario "Creator locked": an admin locks the creator). A stranger who knows an admin's
// email must not be able to stop that admin's sessions and CI tokens beyond the 15 minutes,
// nor stop the tokens at all.

const PASSWORD = "LockoutScopePassword123!";

async function createAdmin() {
  const email = `lock-scope-${randomBytes(4).toString("hex")}@test.local`;
  const id = randomBytes(16).toString("hex");
  await db.insert(users).values({
    id,
    email,
    passwordHash: await argon2.hash(PASSWORD),
    role: "admin",
    status: "active",
    failedLoginAttempts: 0,
    createdAt: new Date().toISOString(),
  });
  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const cookie = (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
  const tokenRes = await app.request("/api/v1/admin/tokens", {
    method: "POST",
    headers: { Cookie: `session=${cookie}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "lock-scope" }),
  });
  const { token } = (await tokenRes.json()) as { token: string };
  return {
    id,
    session: { Cookie: `session=${cookie}` },
    bearer: { Authorization: `Bearer ${token}` },
  };
}

const minutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

async function setLock(id: string, lockedUntil: string | null) {
  await db.update(users).set({ status: "locked", lockedUntil }).where(eq(users.id, id));
}

describe("scope of the brute-force lock (INV-AUTH-004, INV-AUTH-016)", () => {
  it("an expired brute-force lock no longer blocks the session", async () => {
    const admin = await createAdmin();
    await setLock(admin.id, minutes(-1));
    const res = await app.request("/api/v1/invariants", { headers: admin.session });
    expect(res.status).toBe(200);
  });

  it("an expired brute-force lock no longer blocks the creator's tokens", async () => {
    const admin = await createAdmin();
    await setLock(admin.id, minutes(-1));
    const res = await app.request("/api/v1/invariants", { headers: admin.bearer });
    expect(res.status).toBe(200);
  });

  it("an active brute-force lock blocks the session but not the creator's tokens", async () => {
    const admin = await createAdmin();
    await setLock(admin.id, minutes(10));
    expect((await app.request("/api/v1/invariants", { headers: admin.session })).status).toBe(401);
    expect((await app.request("/api/v1/invariants", { headers: admin.bearer })).status).toBe(200);
  });

  it("an admin lock blocks session and tokens", async () => {
    const admin = await createAdmin();
    await setLock(admin.id, null);
    expect((await app.request("/api/v1/invariants", { headers: admin.session })).status).toBe(401);
    expect((await app.request("/api/v1/invariants", { headers: admin.bearer })).status).toBe(401);
  });
});

describe("login password length (INV-AUTH-012, INV-AUTH-004)", () => {
  // The minimum length applies when a password is set (INV-AUTH-025), not when one is tried:
  // a short wrong password is a wrong password — 401, and it counts toward the lock.
  it("a short password for an unknown user is 401, not a validation error", async () => {
    const res = await app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "nobody@example.com", password: "any" }),
    });
    expect(res.status).toBe(401);
  });

  it("a short wrong password counts toward the lock", async () => {
    const admin = await createAdmin();
    const [row] = await db.select().from(users).where(eq(users.id, admin.id));
    await app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: row.email, password: "short" }),
    });
    const [after] = await db.select().from(users).where(eq(users.id, admin.id));
    expect(after.failedLoginAttempts).toBe(1);
  });
});

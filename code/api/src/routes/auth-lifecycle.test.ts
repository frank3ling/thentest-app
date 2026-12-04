import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import { randomBytes, randomUUID, createHash } from "crypto";
import * as argon2 from "argon2";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users, invites, passwordResets } from "../persistence/tables.js";

/**
 * F-API-158 — lockout window and duration (INV-AUTH-004), invite lookup (INV-AUTH-002),
 * reset-token checks and ROLES_ENABLED. Found as surviving mutants in the first mutation
 * run (PR-116).
 */

const PASSWORD = "LifecyclePassword123!";
const FIFTEEN_MIN = 15 * 60 * 1000;
let passwordHash = "";
let adminId = "";

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

async function createUser(fields: Partial<typeof users.$inferInsert> = {}) {
  const id = randomBytes(16).toString("hex");
  const email = `lifecycle-${id}@test.local`;
  await db.insert(users).values({
    id,
    email,
    passwordHash,
    role: "admin",
    status: "active",
    failedLoginAttempts: 0,
    isInitialAdmin: false,
    createdAt: new Date().toISOString(),
    ...fields,
  });
  return { id, email };
}

async function fetchUser(id: string) {
  const [row] = await db.select().from(users).where(eq(users.id, id));
  return row;
}

async function login(email: string, password: string) {
  return app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

beforeAll(async () => {
  passwordHash = await argon2.hash(PASSWORD);
  adminId = (await createUser()).id;
});

describe("F-API-158: lockout window (INV-AUTH-004)", () => {
  it("locks after 10 failures within the window, for 15 minutes", async () => {
    const { id, email } = await createUser();
    for (let i = 0; i < 10; i++) {
      expect((await login(email, "wrong-password")).status).toBe(401);
    }
    const before = Date.now();
    expect((await login(email, PASSWORD)).status).toBe(423);

    const row = await fetchUser(id);
    expect(row.status).toBe("locked");
    const lockMs = new Date(row.lockedUntil ?? 0).getTime() - before;
    expect(lockMs).toBeGreaterThan(FIFTEEN_MIN - 60_000);
    expect(lockMs).toBeLessThanOrEqual(FIFTEEN_MIN);
  });

  it("starts a new window when the last one is older than 15 minutes", async () => {
    const { id, email } = await createUser({
      failedLoginAttempts: 9,
      failedLoginWindowStart: new Date(Date.now() - 16 * 60 * 1000).toISOString(),
    });
    expect((await login(email, "wrong-password")).status).toBe(401);

    const row = await fetchUser(id);
    expect(row.status).toBe("active");
    expect(row.failedLoginAttempts).toBe(1);
    expect(Date.now() - new Date(row.failedLoginWindowStart ?? 0).getTime()).toBeLessThan(60_000);
  });

  it("counts on within a window younger than 15 minutes", async () => {
    const { id, email } = await createUser({
      failedLoginAttempts: 9,
      failedLoginWindowStart: new Date(Date.now() - 14 * 60 * 1000).toISOString(),
    });
    expect((await login(email, "wrong-password")).status).toBe(401);

    const row = await fetchUser(id);
    expect(row.status).toBe("locked");
    expect(row.failedLoginAttempts).toBe(10);
  });

  it("lets the user back in once the lock has expired", async () => {
    const { id, email } = await createUser({
      status: "locked",
      failedLoginAttempts: 10,
      lockedUntil: new Date(Date.now() - 60_000).toISOString(),
    });
    expect((await login(email, PASSWORD)).status).toBe(200);

    const row = await fetchUser(id);
    expect(row.status).toBe("active");
    expect(row.lockedUntil).toBeNull();
  });
});

describe("F-API-158: invite lookup GET /auth/invite/:token (INV-AUTH-002)", () => {
  async function insertInvite(fields: { usedAt?: string; expiresAt?: string } = {}) {
    const token = randomBytes(24).toString("hex");
    const email = `invitee-${token.slice(0, 8)}@test.local`;
    await db.insert(invites).values({
      id: randomUUID(),
      email,
      tokenHash: sha256(token),
      createdBy: adminId,
      expiresAt: fields.expiresAt ?? new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
      usedAt: fields.usedAt ?? null,
      createdAt: new Date().toISOString(),
    });
    return { token, email };
  }

  async function lookup(token: string) {
    const res = await app.request(`/api/v1/auth/invite/${token}`);
    return { status: res.status, body: await res.json() };
  }

  it("returns the invite for a valid token (control)", async () => {
    const { token, email } = await insertInvite();
    expect(await lookup(token)).toEqual({ status: 200, body: { email, isBootstrap: false } });
  });

  it("rejects an unknown token", async () => {
    expect(await lookup("no-such-invite")).toEqual({
      status: 410,
      body: { error: "Invalid invite" },
    });
  });

  it("rejects a used invite", async () => {
    const { token } = await insertInvite({ usedAt: new Date().toISOString() });
    expect(await lookup(token)).toEqual({ status: 410, body: { error: "Invite already used" } });
  });

  it("rejects an expired invite", async () => {
    const { token } = await insertInvite({
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(await lookup(token)).toEqual({ status: 410, body: { error: "Invite expired" } });
  });
});

describe("F-API-158: reset redemption POST /auth/reset/:token (INV-AUTH-021)", () => {
  let lastUserId = "";
  async function insertReset(fields: { usedAt?: string; expiresAt?: string } = {}) {
    const { id: userId } = await createUser();
    lastUserId = userId;
    const token = randomBytes(24).toString("hex");
    await db.insert(passwordResets).values({
      id: randomUUID(),
      userId,
      tokenHash: sha256(token),
      expiresAt: fields.expiresAt ?? new Date(Date.now() + 3600 * 1000).toISOString(),
      usedAt: fields.usedAt ?? null,
      createdAt: new Date().toISOString(),
    });
    return token;
  }

  async function redeem(token: string) {
    const res = await app.request(`/api/v1/auth/reset/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "BrandNewPassword123!" }),
    });
    return { status: res.status, body: await res.json() };
  }

  it("rejects an unknown token with its own message", async () => {
    expect(await redeem("no-such-reset")).toEqual({
      status: 410,
      body: { error: "Invalid reset token" },
    });
  });

  it("INV-AUTH-021: rejects a used token and leaves the password unchanged", async () => {
    const token = await insertReset({ usedAt: new Date().toISOString() });
    expect(await redeem(token)).toEqual({
      status: 410,
      body: { error: "Reset token already used" },
    });
    expect((await fetchUser(lastUserId)).passwordHash).toBe(passwordHash);
  });

  it("INV-AUTH-021: rejects an expired token and leaves the password unchanged", async () => {
    const token = await insertReset({ expiresAt: new Date(Date.now() - 60_000).toISOString() });
    expect(await redeem(token)).toEqual({ status: 410, body: { error: "Reset token expired" } });
    expect((await fetchUser(lastUserId)).passwordHash).toBe(passwordHash);
  });

  it("INV-AUTH-021: a redeemed link cannot change the password a second time", async () => {
    const token = await insertReset();
    expect((await redeem(token)).status).toBe(200);
    const changed = (await fetchUser(lastUserId)).passwordHash;
    expect(changed).not.toBe(passwordHash);
    expect(await redeem(token)).toEqual({
      status: 410,
      body: { error: "Reset token already used" },
    });
    expect((await fetchUser(lastUserId)).passwordHash).toBe(changed);
  });

  it("INV-AUTH-021: a reset link created by an admin expires 15 minutes after creation", async () => {
    const admin = await createUser();
    const loginRes = await login(admin.email, PASSWORD);
    const cookie = (loginRes.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1];
    const target = await createUser();
    const res = await app.request(`/api/v1/admin/users/${target.id}/reset`, {
      method: "POST",
      headers: { Cookie: `session=${cookie}` },
    });
    expect(res.status).toBe(201);
    const [row] = await db
      .select()
      .from(passwordResets)
      .where(eq(passwordResets.userId, target.id));
    // createdAt and expiresAt come from two clock reads, so allow a second of drift.
    expect(
      Math.abs(Date.parse(row.expiresAt) - Date.parse(row.createdAt) - FIFTEEN_MIN),
    ).toBeLessThan(1000);
  });
});

describe("F-API-158: role of invited users (ROLES_ENABLED, INV-AUTH-020)", () => {
  const original = process.env.ROLES_ENABLED;
  afterEach(() => {
    if (original === undefined) delete process.env.ROLES_ENABLED;
    else process.env.ROLES_ENABLED = original;
  });

  async function redeemNewInvite() {
    const token = randomBytes(24).toString("hex");
    await db.insert(invites).values({
      id: randomUUID(),
      email: `role-${token.slice(0, 8)}@test.local`,
      tokenHash: sha256(token),
      createdBy: adminId,
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    });
    const res = await app.request(`/api/v1/auth/invite/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "InvitedPassword123!" }),
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { role: string }).role;
  }

  it("makes every invited user an admin while roles are disabled (Free default)", async () => {
    delete process.env.ROLES_ENABLED;
    expect(await redeemNewInvite()).toBe("admin");
  });

  it("INV-AUTH-020: makes invited users regular users when ROLES_ENABLED=true", async () => {
    process.env.ROLES_ENABLED = "true";
    expect(await redeemNewInvite()).toBe("user");
  });
});

// PR-136: the remaining promises of the 2026-12-02 review (F-API-187, -189, -192).
async function adminSession() {
  const admin = await createUser();
  const res = await login(admin.email, PASSWORD);
  const cookie = (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
  return { Cookie: `session=${cookie}`, "Content-Type": "application/json" };
}

describe("PR-136: revoking a rotated system token (INV-AUTH-022)", () => {
  it("INV-AUTH-022: after revoke, neither the current nor the grace-period secret authenticates", async () => {
    const headers = await adminSession();
    const created = await app.request("/api/v1/admin/tokens", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "revoke-during-grace" }),
    });
    const { id, token: oldToken } = (await created.json()) as { id: string; token: string };
    const rotated = await app.request(`/api/v1/admin/tokens/${id}/rotate`, {
      method: "POST",
      headers,
    });
    const { token: newToken } = (await rotated.json()) as { token: string };
    const use = (t: string) =>
      app.request("/api/v1/invariants", { headers: { Authorization: `Bearer ${t}` } });
    // Control: both secrets work during the grace period (INV-AUTH-014).
    expect((await use(oldToken)).status).toBe(200);
    expect((await use(newToken)).status).toBe(200);

    const revoked = await app.request(`/api/v1/admin/tokens/${id}`, { method: "DELETE", headers });
    expect(revoked.status).toBe(200);
    expect((await use(oldToken)).status).toBe(401);
    expect((await use(newToken)).status).toBe(401);
  });
});

describe("PR-136: a regular invite keeps its email (INV-AUTH-023)", () => {
  it("INV-AUTH-023: an email in the request does not change the address of a regular invite", async () => {
    const token = randomBytes(24).toString("hex");
    const invited = `invited-${token.slice(0, 8)}@test.local`;
    const other = `other-${token.slice(0, 8)}@test.local`;
    await db.insert(invites).values({
      id: randomUUID(),
      email: invited,
      tokenHash: sha256(token),
      createdBy: adminId,
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    });
    const res = await app.request(`/api/v1/auth/invite/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "InvitedPassword123!", email: other }),
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { email: string }).email).toBe(invited);
    expect(await db.select().from(users).where(eq(users.email, other))).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.email, invited))).toHaveLength(1);
  });
});

describe("PR-136: minimum password length (INV-AUTH-025)", () => {
  const SHORT = "123456789"; // 9 characters

  it("INV-AUTH-025: redeeming an invite with 9 characters is 400 and creates no user", async () => {
    const token = randomBytes(24).toString("hex");
    const email = `short-${token.slice(0, 8)}@test.local`;
    await db.insert(invites).values({
      id: randomUUID(),
      email,
      tokenHash: sha256(token),
      createdBy: adminId,
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    });
    const res = await app.request(`/api/v1/auth/invite/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: SHORT }),
    });
    expect(res.status).toBe(400);
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);
  });

  it("INV-AUTH-025: changing the password to 9 characters is 400 and keeps the password", async () => {
    const { id, email } = await createUser();
    const res0 = await login(email, PASSWORD);
    const cookie = (res0.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
    const res = await app.request("/api/v1/auth/password", {
      method: "PATCH",
      headers: { Cookie: `session=${cookie}`, "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: PASSWORD, newPassword: SHORT }),
    });
    expect(res.status).toBe(400);
    expect((await fetchUser(id)).passwordHash).toBe(passwordHash);
  });

  it("INV-AUTH-025: redeeming a reset link with 9 characters is 400 and keeps the password", async () => {
    const { id } = await createUser();
    const token = randomBytes(24).toString("hex");
    await db.insert(passwordResets).values({
      id: randomUUID(),
      userId: id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      usedAt: null,
      createdAt: new Date().toISOString(),
    });
    const res = await app.request(`/api/v1/auth/reset/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: SHORT }),
    });
    expect(res.status).toBe(400);
    expect((await fetchUser(id)).passwordHash).toBe(passwordHash);
  });
});

// F-API-199: surviving mutants of the second full mutation run (2026-12-04).
describe("F-API-199: invite redemption, password change and reset lookup", () => {
  async function insertInviteFor(email: string) {
    const token = randomBytes(24).toString("hex");
    await db.insert(invites).values({
      id: randomUUID(),
      email,
      tokenHash: sha256(token),
      createdBy: adminId,
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    });
    return token;
  }

  async function redeem(token: string) {
    return app.request(`/api/v1/auth/invite/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "InvitedPassword123!" }),
    });
  }

  it("an invite for an email that already has an account is 409 'Email already registered'", async () => {
    const { email } = await createUser();
    const res = await redeem(await insertInviteFor(email));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Email already registered" });
  });

  it("a redeemed invite creates an active user", async () => {
    const res = await redeem(await insertInviteFor(`f199-${randomUUID().slice(0, 8)}@test.local`));
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    expect((await fetchUser(id)).status).toBe("active");
  });

  it("a wrong current password is 401 'Current password is incorrect'", async () => {
    const { email } = await createUser();
    const cookie = (await login(email, PASSWORD)).headers.get("set-cookie")?.split(";")[0] ?? "";
    const res = await app.request("/api/v1/auth/password", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        currentPassword: "wrong-password",
        newPassword: "AnotherPassword123!",
      }),
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Current password is incorrect" });
  });

  it("GET /auth/reset/:token rejects an unknown token and accepts a valid one", async () => {
    const unknown = await app.request("/api/v1/auth/reset/no-such-reset");
    expect(unknown.status).toBe(410);
    expect(await unknown.json()).toEqual({ error: "Invalid reset token" });

    const { id: userId } = await createUser();
    const token = randomBytes(24).toString("hex");
    await db.insert(passwordResets).values({
      id: randomUUID(),
      userId,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    });
    expect((await app.request(`/api/v1/auth/reset/${token}`)).status).toBe(200);
  });
});

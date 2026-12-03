import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import {
  users,
  systemTokens,
  invariants,
  protocolEntries,
  invites,
  passwordResets,
} from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes, createHash } from "crypto";
import { eq } from "drizzle-orm";
import { getOpenApiDocument } from "../openapi.js";

/**
 * Admin & Auth flow tests for coverage.
 * Covers: token CRUD, user list, lock/unlock, delete, role change,
 *         password change, password reset.
 */

const ADMIN_EMAIL = "admin-flow@test.local";
const USER_EMAIL = "user-flow@test.local";
const PASSWORD = "FlowTestPassword123!";
let adminCookie: string;
let adminId: string;
let userId: string;

async function createUser(email: string, role: "admin" | "user", isInitial = false) {
  const hash = await argon2.hash(PASSWORD);
  const id = randomBytes(16).toString("hex");
  await db.insert(users).values({
    id,
    email,
    passwordHash: hash,
    role,
    status: "active",
    failedLoginAttempts: 0,
    isInitialAdmin: isInitial,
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
  const setCookie = res.headers.get("set-cookie") ?? "";
  const match = setCookie.match(/session=([^;]+)/);
  return match?.[1] ?? "";
}

function h(cookie: string) {
  return { Cookie: `session=${cookie}`, "Content-Type": "application/json" };
}

describe("Admin & Auth Flows", () => {
  beforeAll(async () => {
    adminId = await createUser(ADMIN_EMAIL, "admin", true);
    userId = await createUser(USER_EMAIL, "user");
    adminCookie = await login(ADMIN_EMAIL);
  });

  // --- System Tokens ---
  describe("System Tokens", () => {
    it("lists tokens (initially empty or from other tests)", async () => {
      const res = await app.request("/api/v1/admin/tokens", { headers: h(adminCookie) });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data)).toBe(true);
    });

    it("lists tokens sorted by createdAt descending", async () => {
      const res1 = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ name: "token-first" }),
      });
      const { id: id1 } = (await res1.json()) as { id: string };

      await new Promise((resolve) => setTimeout(resolve, 10));

      const res2 = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ name: "token-second" }),
      });
      const { id: id2 } = (await res2.json()) as { id: string };

      const listRes = await app.request("/api/v1/admin/tokens", { headers: h(adminCookie) });
      expect(listRes.status).toBe(200);
      const data = (await listRes.json()) as Array<{ id: string; name: string }>;

      const index1 = data.findIndex((t) => t.id === id1);
      const index2 = data.findIndex((t) => t.id === id2);
      expect(index2).toBeLessThan(index1);
    });

    it("creates a token with expiry", async () => {
      const res = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ name: "expiring-token", expiresIn: 7 }),
      });
      expect(res.status).toBe(201);
      const data = (await res.json()) as { id: string; token: string; expiresAt: string };
      expect(data.token).toHaveLength(64);
      expect(data.expiresAt).toBeDefined();
    });

    it("rejects an expiry too large for a date with 400, not 500", async () => {
      const res = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ name: "huge-expiry", expiresIn: 1e12 }),
      });
      expect(res.status).toBe(400);
    });

    it("rejects token creation with invalid body", async () => {
      const res = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(400);
    });

    it("revokes a token", async () => {
      const createRes = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ name: "to-revoke" }),
      });
      const { id } = (await createRes.json()) as { id: string };

      const delRes = await app.request(`/api/v1/admin/tokens/${id}`, {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(delRes.status).toBe(200);
    });

    it("returns 404 for revoking non-existent token", async () => {
      const res = await app.request("/api/v1/admin/tokens/nonexistent", {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(404);
    });

    it("stores token as SHA-256 hash, not plaintext (INV-AUTH-008)", async () => {
      const res = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ name: "hash-check-token" }),
      });
      const { id, token } = (await res.json()) as { id: string; token: string };
      const expectedHash = createHash("sha256").update(token).digest("hex");

      const row = await db
        .select({ tokenHash: systemTokens.tokenHash })
        .from(systemTokens)
        .where(eq(systemTokens.id, id))
        .then((r) => r[0]);
      expect(row?.tokenHash).toBe(expectedHash);
    });

    // PR-104: rotation with grace period.
    describe("Rotation", () => {
      it("rotates a token, returning a new value and a grace-period expiry", async () => {
        const createRes = await app.request("/api/v1/admin/tokens", {
          method: "POST",
          headers: h(adminCookie),
          body: JSON.stringify({ name: "to-rotate" }),
        });
        const { id, token: oldToken } = (await createRes.json()) as { id: string; token: string };

        const rotateRes = await app.request(`/api/v1/admin/tokens/${id}/rotate`, {
          method: "POST",
          headers: h(adminCookie),
        });
        expect(rotateRes.status).toBe(201);
        const { token: newToken, previousExpiresAt } = (await rotateRes.json()) as {
          token: string;
          previousExpiresAt: string;
        };
        expect(newToken).toHaveLength(64);
        expect(newToken).not.toBe(oldToken);
        expect(new Date(previousExpiresAt).getTime()).toBeGreaterThan(Date.now());
      });

      it("both old and new secrets authenticate during the grace period (INV-AUTH-014)", async () => {
        const createRes = await app.request("/api/v1/admin/tokens", {
          method: "POST",
          headers: h(adminCookie),
          body: JSON.stringify({ name: "grace-period-both-valid" }),
        });
        const { id, token: oldToken } = (await createRes.json()) as { id: string; token: string };

        const rotateRes = await app.request(`/api/v1/admin/tokens/${id}/rotate`, {
          method: "POST",
          headers: h(adminCookie),
        });
        const { token: newToken } = (await rotateRes.json()) as { token: string };

        const oldAuthRes = await app.request("/api/v1/invariants", {
          headers: { Authorization: `Bearer ${oldToken}` },
        });
        const newAuthRes = await app.request("/api/v1/invariants", {
          headers: { Authorization: `Bearer ${newToken}` },
        });
        expect(oldAuthRes.status).toBe(200);
        expect(newAuthRes.status).toBe(200);
      });

      it("old secret stops authenticating after the grace period ends (INV-AUTH-015)", async () => {
        const createRes = await app.request("/api/v1/admin/tokens", {
          method: "POST",
          headers: h(adminCookie),
          body: JSON.stringify({ name: "grace-period-expired" }),
        });
        const { id, token: oldToken } = (await createRes.json()) as { id: string; token: string };

        await app.request(`/api/v1/admin/tokens/${id}/rotate`, {
          method: "POST",
          headers: h(adminCookie),
        });

        // Simulate the grace period already having ended.
        await db
          .update(systemTokens)
          .set({ previousExpiresAt: new Date(Date.now() - 1000).toISOString() })
          .where(eq(systemTokens.id, id));

        const oldAuthRes = await app.request("/api/v1/invariants", {
          headers: { Authorization: `Bearer ${oldToken}` },
        });
        expect(oldAuthRes.status).toBe(401);
      });

      it("records lastUsedAt on successful bearer authentication", async () => {
        const createRes = await app.request("/api/v1/admin/tokens", {
          method: "POST",
          headers: h(adminCookie),
          body: JSON.stringify({ name: "last-used-tracking" }),
        });
        const { id, token } = (await createRes.json()) as { id: string; token: string };

        await app.request("/api/v1/invariants", {
          headers: { Authorization: `Bearer ${token}` },
        });

        const row = await db
          .select({ lastUsedAt: systemTokens.lastUsedAt })
          .from(systemTokens)
          .where(eq(systemTokens.id, id))
          .then((r) => r[0]);
        expect(row?.lastUsedAt).not.toBeNull();
      });

      it("returns 404 for rotating a non-existent token", async () => {
        const res = await app.request("/api/v1/admin/tokens/nonexistent/rotate", {
          method: "POST",
          headers: h(adminCookie),
        });
        expect(res.status).toBe(404);
      });

      it("returns 409 for rotating a revoked token", async () => {
        const createRes = await app.request("/api/v1/admin/tokens", {
          method: "POST",
          headers: h(adminCookie),
          body: JSON.stringify({ name: "revoked-then-rotate" }),
        });
        const { id } = (await createRes.json()) as { id: string };

        await app.request(`/api/v1/admin/tokens/${id}`, {
          method: "DELETE",
          headers: h(adminCookie),
        });

        const rotateRes = await app.request(`/api/v1/admin/tokens/${id}/rotate`, {
          method: "POST",
          headers: h(adminCookie),
        });
        expect(rotateRes.status).toBe(409);
      });

      it("a second rotation drops the earlier previous secret (only two valid at once)", async () => {
        const createRes = await app.request("/api/v1/admin/tokens", {
          method: "POST",
          headers: h(adminCookie),
          body: JSON.stringify({ name: "double-rotate" }),
        });
        const { id, token: original } = (await createRes.json()) as { id: string; token: string };

        await app.request(`/api/v1/admin/tokens/${id}/rotate`, {
          method: "POST",
          headers: h(adminCookie),
        });
        // Rotating again while `original` is still in its grace period should invalidate it —
        // only the most recent "previous" secret stays valid (INV-AUTH-014: at most two).
        await app.request(`/api/v1/admin/tokens/${id}/rotate`, {
          method: "POST",
          headers: h(adminCookie),
        });

        const originalAuthRes = await app.request("/api/v1/invariants", {
          headers: { Authorization: `Bearer ${original}` },
        });
        expect(originalAuthRes.status).toBe(401);
      });
    });
  });

  // --- User Management ---
  describe("User Management", () => {
    it("lists all users", async () => {
      const res = await app.request("/api/v1/admin/users", { headers: h(adminCookie) });
      expect(res.status).toBe(200);
      const data = (await res.json()) as Array<{ id: string }>;
      expect(data.length).toBeGreaterThanOrEqual(2);
    });

    it("documents every field of the user list in the OpenAPI schema (F-API-180)", async () => {
      const res = await app.request("/api/v1/admin/users", { headers: h(adminCookie) });
      const data = (await res.json()) as Record<string, unknown>[];
      const returned = [...new Set(data.flatMap((u) => Object.keys(u)))].sort();

      const doc = JSON.parse(JSON.stringify(getOpenApiDocument())) as {
        paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
      };
      const ok = doc.paths["/api/v1/admin/users"].get.responses["200"] as {
        content: { "application/json": { schema: { items: { properties: object } } } };
      };
      const documented = Object.keys(ok.content["application/json"].schema.items.properties).sort();
      expect(returned).toEqual(documented);
    });

    it("lists all users sorted alphabetically by email ascending", async () => {
      const idZ = await createUser("z-flow@test.local", "user");
      const idA = await createUser("a-flow@test.local", "user");

      const res = await app.request("/api/v1/admin/users", { headers: h(adminCookie) });
      expect(res.status).toBe(200);
      const data = (await res.json()) as Array<{ id: string; email: string }>;

      const emails = data.map((u) => u.email);
      const sortedEmails = [...emails].sort((a, b) => a.localeCompare(b));
      expect(emails).toEqual(sortedEmails);

      await db.delete(users).where(eq(users.id, idZ));
      await db.delete(users).where(eq(users.id, idA));
    });

    it("locks a user", async () => {
      const res = await app.request(`/api/v1/admin/users/${userId}/lock`, {
        method: "PATCH",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(200);
    });

    it("unlocks a user", async () => {
      const res = await app.request(`/api/v1/admin/users/${userId}/unlock`, {
        method: "PATCH",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(200);
    });

    // INV-AUTH-016 (PR-122) — locking the creator disables their tokens until unlock.
    it("token of a locked creator does not authenticate, works again after unlock (INV-AUTH-016)", async () => {
      const creatorId = await createUser("token-creator@test.local", "admin");
      const creatorCookie = await login("token-creator@test.local");
      const createRes = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(creatorCookie),
        body: JSON.stringify({ name: "creator-lock" }),
      });
      const { token } = (await createRes.json()) as { token: string };
      const bearer = { Authorization: `Bearer ${token}` };
      expect((await app.request("/api/v1/invariants", { headers: bearer })).status).toBe(200);

      await app.request(`/api/v1/admin/users/${creatorId}/lock`, {
        method: "PATCH",
        headers: h(adminCookie),
      });
      expect((await app.request("/api/v1/invariants", { headers: bearer })).status).toBe(401);

      await app.request(`/api/v1/admin/users/${creatorId}/unlock`, {
        method: "PATCH",
        headers: h(adminCookie),
      });
      expect((await app.request("/api/v1/invariants", { headers: bearer })).status).toBe(200);
    });

    it("rejects locking non-existent user", async () => {
      const res = await app.request("/api/v1/admin/users/nonexistent/lock", {
        method: "PATCH",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(404);
    });

    it("rejects unlocking non-existent user", async () => {
      const res = await app.request("/api/v1/admin/users/nonexistent/unlock", {
        method: "PATCH",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(404);
    });

    // Both checks need their own test: if the initial admin locks themselves, the own-account check
    // answers first, so the initial-admin check is only reached from another admin.
    it("rejects locking the initial admin by another admin (INV-AUTH-007)", async () => {
      const otherAdminEmail = "lock-initial-dave@test.local";
      await createUser(otherAdminEmail, "admin");
      const daveCookie = await login(otherAdminEmail);
      const res = await app.request(`/api/v1/admin/users/${adminId}/lock`, {
        method: "PATCH",
        headers: h(daveCookie),
      });
      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: string }).error).toBe("Cannot lock initial admin");
    });

    it("rejects locking own account, also for an admin who is not the initial admin (INV-AUTH-010)", async () => {
      const otherAdminEmail = "lock-self-erin@test.local";
      const erinId = await createUser(otherAdminEmail, "admin");
      const erinCookie = await login(otherAdminEmail);
      const res = await app.request(`/api/v1/admin/users/${erinId}/lock`, {
        method: "PATCH",
        headers: h(erinCookie),
      });
      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: string }).error).toBe("Cannot lock own account");
    });

    it("generates password reset token", async () => {
      const res = await app.request(`/api/v1/admin/users/${userId}/reset`, {
        method: "POST",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(201);
      const data = (await res.json()) as { token: string; expiresAt: string };
      expect(data.token).toHaveLength(64);
    });

    it("rejects password reset for non-existent user", async () => {
      const res = await app.request("/api/v1/admin/users/nonexistent/reset", {
        method: "POST",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(404);
    });

    it("rejects a reset link for the initial admin, even from another admin (REQ-AUTH-025, INV-AUTH-007)", async () => {
      const otherAdminEmail = "reset-initial-carol@test.local";
      await createUser(otherAdminEmail, "admin");
      const carolCookie = await login(otherAdminEmail);

      for (const cookie of [carolCookie, adminCookie]) {
        const res = await app.request(`/api/v1/admin/users/${adminId}/reset`, {
          method: "POST",
          headers: h(cookie),
        });
        expect(res.status).toBe(409);
        const body = (await res.json()) as { error: string };
        expect(body.error).toBe("Cannot reset initial admin");
      }

      const rows = await db.select().from(passwordResets).where(eq(passwordResets.userId, adminId));
      expect(rows).toHaveLength(0);
    });

    it("documents 409 for the reset of the initial admin in OpenAPI (REQ-AUTH-025)", async () => {
      const doc = getOpenApiDocument() as unknown as {
        paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
      };
      expect(doc.paths["/api/v1/admin/users/{id}/reset"].post.responses).toHaveProperty("409");
    });

    it("INV-AUTH-006: deletes user and anonymizes references (createdBy, updatedBy, invites)", async () => {
      const victimId = await createUser("to-delete@test.local", "user");

      // Insert invariant created by victim
      const invId = "inv-test-gdpr";
      await db.insert(invariants).values({
        id: invId,
        title: "GDPR Test Invariant",
        statement: "An invariant for testing GDPR",
        severity: "medium",
        assertion: "true",
        failureIndicator: "false",
        referenceUrl: "https://example.com",
        createdBy: victimId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      // Insert invariant created by someone else but last updated by victim
      const updatedInvId = "inv-test-gdpr-updated";
      await db.insert(invariants).values({
        id: updatedInvId,
        title: "GDPR Updated-By Invariant",
        statement: "An invariant last edited by the deleted user",
        severity: "medium",
        assertion: "true",
        failureIndicator: "false",
        referenceUrl: "https://example.com",
        createdBy: adminId,
        updatedBy: victimId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      // Insert protocol entry created by victim
      const protId = "prot-test-gdpr";
      await db.insert(protocolEntries).values({
        id: protId,
        invariantId: invId,
        result: "passed",
        testedAt: new Date().toISOString(),
        createdBy: victimId,
        createdAt: new Date().toISOString(),
      });

      // Create a token created by victim
      const tokenValue = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(tokenValue).digest("hex");
      const tokenId = "tok-test-gdpr";
      await db.insert(systemTokens).values({
        id: tokenId,
        name: "victim-token",
        tokenHash,
        tokenSuffix: tokenValue.slice(-6),
        createdBy: victimId,
        createdAt: new Date().toISOString(),
      });

      // The (redeemed) invite that brought the victim in carries their email
      const inviteId = "invite-test-gdpr";
      await db.insert(invites).values({
        id: inviteId,
        email: "to-delete@test.local",
        tokenHash: createHash("sha256").update(randomBytes(16)).digest("hex"),
        createdBy: adminId,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        usedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      });

      const res = await app.request(`/api/v1/admin/users/${victimId}`, {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(200);

      // No PII left behind in the invite addressed to the victim (F-API-155)
      const invite = await db
        .select()
        .from(invites)
        .where(eq(invites.id, inviteId))
        .then((r) => r[0]);
      expect(invite?.email).toBe("[deleted]");

      // Verify user is gone
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, victimId))
        .then((r) => r[0]);
      expect(user).toBeUndefined();

      // Verify references are anonymized to "[deleted]"
      const inv = await db
        .select()
        .from(invariants)
        .where(eq(invariants.id, invId))
        .then((r) => r[0]);
      expect(inv?.createdBy).toBe("[deleted]");

      // INV-AUTH-006: updatedBy references are anonymized too; createdBy of others stays
      const updatedInv = await db
        .select()
        .from(invariants)
        .where(eq(invariants.id, updatedInvId))
        .then((r) => r[0]);
      expect(updatedInv?.updatedBy).toBe("[deleted]");
      expect(updatedInv?.createdBy).toBe(adminId);

      const prot = await db
        .select()
        .from(protocolEntries)
        .where(eq(protocolEntries.id, protId))
        .then((r) => r[0]);
      expect(prot?.createdBy).toBe("[deleted]");

      const token = await db
        .select()
        .from(systemTokens)
        .where(eq(systemTokens.id, tokenId))
        .then((r) => r[0]);
      expect(token?.createdBy).toBe("[deleted]");
    });

    it("rejects deleting initial admin", async () => {
      const res = await app.request(`/api/v1/admin/users/${adminId}`, {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(409);
    });

    it("rejects deleting non-existent user", async () => {
      const res = await app.request("/api/v1/admin/users/nonexistent", {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(404);
    });
  });

  // --- Password Change ---
  describe("Password Change", () => {
    it("changes password with correct current password", async () => {
      const userCookie = await login(USER_EMAIL);
      const res = await app.request("/api/v1/auth/password", {
        method: "PATCH",
        headers: h(userCookie),
        body: JSON.stringify({
          currentPassword: PASSWORD,
          newPassword: "NewPassword456!",
        }),
      });
      expect(res.status).toBe(200);

      // Stored as argon2id with a 32-byte salt (INV-COMPL-006, F-API-156)
      const stored = await db
        .select()
        .from(users)
        .where(eq(users.email, USER_EMAIL))
        .then((r) => r[0].passwordHash);
      const [, type, , , salt] = stored.split("$");
      expect(type).toBe("argon2id");
      expect(Buffer.from(salt, "base64").length).toBeGreaterThanOrEqual(32);

      // Reset password back for other tests
      const hash = await argon2.hash(PASSWORD);
      await db.update(users).set({ passwordHash: hash }).where(eq(users.email, USER_EMAIL));
    });

    it("rejects wrong current password", async () => {
      const userCookie = await login(USER_EMAIL);
      const res = await app.request("/api/v1/auth/password", {
        method: "PATCH",
        headers: h(userCookie),
        body: JSON.stringify({
          currentPassword: "wrong-password-here",
          newPassword: "NewPassword456!",
        }),
      });
      expect(res.status).toBe(401);
    });

    it("rejects short new password", async () => {
      const userCookie = await login(USER_EMAIL);
      const res = await app.request("/api/v1/auth/password", {
        method: "PATCH",
        headers: h(userCookie),
        body: JSON.stringify({
          currentPassword: PASSWORD,
          newPassword: "short",
        }),
      });
      expect(res.status).toBe(400);
    });
  });

  // --- Password Reset ---
  describe("Password Reset", () => {
    it("redeems a valid reset token", async () => {
      // Generate reset via admin
      const resetRes = await app.request(`/api/v1/admin/users/${userId}/reset`, {
        method: "POST",
        headers: h(adminCookie),
      });
      const { token } = (await resetRes.json()) as { token: string };

      // Redeem it
      const res = await app.request(`/api/v1/auth/reset/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "ResetPassword789!" }),
      });
      expect(res.status).toBe(200);

      // Restore password
      const hash = await argon2.hash(PASSWORD);
      await db.update(users).set({ passwordHash: hash }).where(eq(users.id, userId));
    });

    it("rejects invalid reset token", async () => {
      const res = await app.request("/api/v1/auth/reset/nonexistenttoken", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "ValidPassword123!" }),
      });
      expect(res.status).toBe(410);
    });

    it("rejects already-used reset token", async () => {
      // Generate and use a token
      const resetRes = await app.request(`/api/v1/admin/users/${userId}/reset`, {
        method: "POST",
        headers: h(adminCookie),
      });
      const { token } = (await resetRes.json()) as { token: string };

      await app.request(`/api/v1/auth/reset/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "FirstUsePassword1!" }),
      });

      // Try again
      const res = await app.request(`/api/v1/auth/reset/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "SecondUsePassword!" }),
      });
      expect(res.status).toBe(410);

      // Restore password
      const hash = await argon2.hash(PASSWORD);
      await db.update(users).set({ passwordHash: hash }).where(eq(users.id, userId));
    });

    it("rejects short password on reset", async () => {
      const resetRes = await app.request(`/api/v1/admin/users/${userId}/reset`, {
        method: "POST",
        headers: h(adminCookie),
      });
      const { token } = (await resetRes.json()) as { token: string };

      const res = await app.request(`/api/v1/auth/reset/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "short" }),
      });
      expect(res.status).toBe(400);
    });

    it("rejects expired reset token", async () => {
      const resetRes = await app.request(`/api/v1/admin/users/${userId}/reset`, {
        method: "POST",
        headers: h(adminCookie),
      });
      const { token } = (await resetRes.json()) as { token: string };

      // Expire the token by setting expiresAt in the past
      const tokenHash = (await import("crypto")).createHash("sha256").update(token).digest("hex");
      const { passwordResets } = await import("../persistence/tables.js");
      await db
        .update(passwordResets)
        .set({ expiresAt: new Date(Date.now() - 60000).toISOString() })
        .where(eq(passwordResets.tokenHash, tokenHash));

      const res = await app.request(`/api/v1/auth/reset/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "ExpiredTokenPW123!" }),
      });
      expect(res.status).toBe(410);
    });
  });

  // --- Query Parameter Validation ---
  describe("Query Parameter Validation", () => {
    it("rejects invalid status filter on invariants", async () => {
      const res = await app.request("/api/v1/invariants?status=bogus", {
        headers: h(adminCookie),
      });
      expect(res.status).toBe(400);
    });

    it("rejects invalid severity filter on invariants", async () => {
      const res = await app.request("/api/v1/invariants?severity=bogus", {
        headers: h(adminCookie),
      });
      expect(res.status).toBe(400);
    });

    it("rejects non-numeric limit on invariants", async () => {
      const res = await app.request("/api/v1/invariants?limit=abc", {
        headers: h(adminCookie),
      });
      expect(res.status).toBe(400);
    });

    it("rejects invalid result filter on protocol", async () => {
      const res = await app.request("/api/v1/protocol?result=bogus", {
        headers: h(adminCookie),
      });
      expect(res.status).toBe(400);
    });

    it("rejects non-numeric offset on protocol", async () => {
      const res = await app.request("/api/v1/protocol?offset=abc", {
        headers: h(adminCookie),
      });
      expect(res.status).toBe(400);
    });
  });

  // --- Protocol Listing & Getting ---
  describe("Protocol List/Get", () => {
    let invariantId: string;

    beforeAll(async () => {
      // Create an invariant + activate it
      const createRes = await app.request("/api/v1/invariants", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({
          title: "Protocol Test Inv",
          statement: "For protocol coverage",
          severity: "low",
          assertion: "A",
          failureIndicator: "B",
          referenceUrl: "https://example.com/test",
        }),
      });
      const inv = (await createRes.json()) as { id: string };
      invariantId = inv.id;

      await app.request(`/api/v1/invariants/${invariantId}/status`, {
        method: "PATCH",
        headers: h(adminCookie),
        body: JSON.stringify({ status: "active" }),
      });

      // Create a protocol entry
      await app.request("/api/v1/protocol", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({
          invariantId,
          result: "passed",
          agent: "coverage-agent",
          sessionId: "sess-001",
          release: "v0.1.0",
          scope: "api",
        }),
      });
    });

    it("lists protocol entries with filters", async () => {
      const res = await app.request(
        `/api/v1/protocol?invariantId=${invariantId}&result=passed&sessionId=sess-001`,
        { headers: h(adminCookie) },
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as { data: Array<{ id: string }> };
      expect(data.data.length).toBeGreaterThanOrEqual(1);
    });

    it("filters protocol entries by severity", async () => {
      const res = await app.request("/api/v1/protocol?severity=low", { headers: h(adminCookie) });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { data: Array<{ id: string }> };
      expect(data.data.length).toBeGreaterThanOrEqual(1);

      // Scoped to this invariant: other test files share the DB and may log high-severity entries.
      const resEmpty = await app.request(
        `/api/v1/protocol?severity=high&invariantId=${invariantId}`,
        { headers: h(adminCookie) },
      );
      expect(resEmpty.status).toBe(200);
      const dataEmpty = (await resEmpty.json()) as { data: Array<{ id: string }> };
      expect(dataEmpty.data.length).toBe(0);
    });

    it("lists with pagination params", async () => {
      const res = await app.request("/api/v1/protocol?limit=10&offset=0", {
        headers: h(adminCookie),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { meta: { limit: number; offset: number } };
      expect(data.meta.limit).toBe(10);
      expect(data.meta.offset).toBe(0);
    });

    it("gets a single protocol entry by ID", async () => {
      // Get the first entry
      const listRes = await app.request(`/api/v1/protocol?invariantId=${invariantId}`, {
        headers: h(adminCookie),
      });
      const list = (await listRes.json()) as { data: Array<{ id: string }> };
      const entryId = list.data[0].id;

      const res = await app.request(`/api/v1/protocol/${entryId}`, {
        headers: h(adminCookie),
      });
      expect(res.status).toBe(200);
    });

    it("returns 404 for non-existent protocol entry", async () => {
      const res = await app.request("/api/v1/protocol/nonexistent", {
        headers: h(adminCookie),
      });
      expect(res.status).toBe(404);
    });

    it("rejects PUT on protocol entries", async () => {
      const listRes = await app.request(`/api/v1/protocol?invariantId=${invariantId}`, {
        headers: h(adminCookie),
      });
      const list = (await listRes.json()) as { data: Array<{ id: string }> };
      const entryId = list.data[0].id;

      const res = await app.request(`/api/v1/protocol/${entryId}`, {
        method: "PUT",
        headers: h(adminCookie),
        body: JSON.stringify({ result: "failed" }),
      });
      expect(res.status).toBe(405);
    });
  });

  // --- Invite edge cases ---
  describe("Invite Edge Cases", () => {
    it("rejects invite creation for already-registered email", async () => {
      const res = await app.request("/api/v1/admin/invites", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ email: USER_EMAIL }),
      });
      expect(res.status).toBe(409);
    });

    it("INV-AUTH-002: a new invite expires 48 h after its creation", async () => {
      const email = `ttl-${randomBytes(4).toString("hex")}@test.local`;
      const startedAt = Date.now();
      const res = await app.request("/api/v1/admin/invites", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ email }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as { id: string; expiresAt: string };
      const H48 = 48 * 60 * 60 * 1000;
      expect(Math.abs(Date.parse(body.expiresAt) - (startedAt + H48))).toBeLessThanOrEqual(5000);

      const [row] = await db.select().from(invites).where(eq(invites.id, body.id));
      expect(row.expiresAt).toBe(body.expiresAt);
      expect(
        Math.abs(Date.parse(row.expiresAt) - Date.parse(row.createdAt) - H48),
      ).toBeLessThanOrEqual(5000);
    });

    it("rejects invite with invalid token", async () => {
      const res = await app.request("/api/v1/auth/invite/nonexistent-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "ValidPassword123!" }),
      });
      expect(res.status).toBe(410);
    });
  });

  // --- Branch Coverage Edge Cases ---
  describe("Branch Coverage Edge Cases", () => {
    it("rejects password change when authenticated via system token (403)", async () => {
      // Create a system token first
      const createRes = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ name: "pw-change-token" }),
      });
      const { token } = (await createRes.json()) as { token: string };

      const res = await app.request("/api/v1/auth/password", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          currentPassword: PASSWORD,
          newPassword: "NewPassword456!",
        }),
      });
      expect(res.status).toBe(403);
    });

    it("rejects redeeming invite for an email that is already registered (409)", async () => {
      const email = "registered-twice@test.local";
      // Create invite
      const inviteRes = await app.request("/api/v1/admin/invites", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ email }),
      });
      expect(inviteRes.status).toBe(201);
      const { token } = (await inviteRes.json()) as { token: string };

      // Manually register the user first (or create another user with that email)
      await createUser(email, "user");

      // Now try to redeem the invite with the same email
      const redeemRes = await app.request(`/api/v1/auth/invite/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "ValidPassword123!" }),
      });
      expect(redeemRes.status).toBe(409);
    });

    it("exercises repository default parameter branches directly", async () => {
      const { userRepository } = await import("../repositories/user.repository.js");
      const { invariantRepository } = await import("../repositories/invariant.repository.js");
      const { protocolRepository } = await import("../repositories/protocol.repository.js");

      // user repo
      await userRepository.findInviteByHash("bogus-hash", db);
      await userRepository.listSystemTokens(db);
      await userRepository.findById("bogus-id", db);
      await userRepository.findResetByHash("bogus-hash", db);
      await userRepository.findSystemTokenById("bogus-id", db);
      await userRepository.findByEmail("bogus-email@test.local", db);
      await userRepository.listUsers(db);
      await userRepository.countAdmins(db);

      // invariant repo
      await invariantRepository.findById("bogus-id", db);
      await invariantRepository.getLabels("bogus-id", db);
      await invariantRepository.getLabelsForInvariants([], db);
      await invariantRepository.getLabelsForInvariants(["bogus-id"], db);

      // protocol repo
      await protocolRepository.findById("bogus-id", db);
      await protocolRepository.getLabels("bogus-id", db);
      await protocolRepository.getLabelsForProtocols([], db);
      await protocolRepository.getLabelsForProtocols(["bogus-id"], db);
      await protocolRepository.queryAndCount({}, 1, 0, db);
    });

    it("returns 401 on /me if user has been deleted", async () => {
      const email = "temp-me-victim@test.local";
      const victimId = await createUser(email, "user");
      const victimCookie = await login(email);

      // Now delete the user
      await app.request(`/api/v1/admin/users/${victimId}`, {
        method: "DELETE",
        headers: h(adminCookie),
      });

      // Now try /me with victim's cookie
      const res = await app.request("/api/v1/auth/me", {
        headers: h(victimCookie),
      });
      expect(res.status).toBe(401);
    });

    it("fails login for a user locked by administrator (423)", async () => {
      const email = "to-lock-login@test.local";
      const lockId = await createUser(email, "user");
      await app.request(`/api/v1/admin/users/${lockId}/lock`, {
        method: "PATCH",
        headers: h(adminCookie),
      });
      const res = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: PASSWORD }),
      });
      expect(res.status).toBe(423);
      const body = (await res.json()) as any;
      expect(body.error).toBe("Account locked by administrator");
    });

    it("rejects invalid query parameters on GET protocol (400)", async () => {
      const res = await app.request("/api/v1/protocol?limit=abc", {
        headers: h(adminCookie),
      });
      expect(res.status).toBe(400);
    });

    it("exercises additional route catch blocks using service mocks", async () => {
      const { vi } = await import("vitest");
      const { userService } = await import("../services/user.service.js");
      const { authService } = await import("../services/auth.service.js");
      const { invariantService } = await import("../services/invariant.service.js");
      const { protocolService } = await import("../services/protocol.service.js");

      // 1. admin.ts error routes
      const mockErr = new Error("Custom error");
      (mockErr as any).statusCode = 500;

      const createInviteSpy = vi.spyOn(userService, "createInvite").mockImplementation(() => {
        throw mockErr;
      });
      const res1 = await app.request("/api/v1/admin/invites", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ email: "error-invite@test.local" }),
      });
      expect(res1.status).toBe(500);
      createInviteSpy.mockRestore();

      const createTokenSpy = vi.spyOn(userService, "createToken").mockImplementation(() => {
        throw mockErr;
      });
      const res2 = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ name: "error-token" }),
      });
      expect(res2.status).toBe(500);
      createTokenSpy.mockRestore();

      const revokeTokenSpy = vi.spyOn(userService, "revokeToken").mockImplementation(() => {
        throw mockErr;
      });
      const res3 = await app.request("/api/v1/admin/tokens/some-id", {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(res3.status).toBe(500);
      revokeTokenSpy.mockRestore();

      const resetSpy = vi.spyOn(userService, "createPasswordReset").mockImplementation(() => {
        throw mockErr;
      });
      const res4 = await app.request(`/api/v1/admin/users/${userId}/reset`, {
        method: "POST",
        headers: h(adminCookie),
      });
      expect(res4.status).toBe(500);
      resetSpy.mockRestore();

      const lockSpy = vi.spyOn(userService, "lockUser").mockImplementation(() => {
        throw mockErr;
      });
      const res5 = await app.request(`/api/v1/admin/users/${userId}/lock`, {
        method: "PATCH",
        headers: h(adminCookie),
      });
      expect(res5.status).toBe(500);
      lockSpy.mockRestore();

      const unlockSpy = vi.spyOn(userService, "unlockUser").mockImplementation(() => {
        throw mockErr;
      });
      const res6 = await app.request(`/api/v1/admin/users/${userId}/unlock`, {
        method: "PATCH",
        headers: h(adminCookie),
      });
      expect(res6.status).toBe(500);
      unlockSpy.mockRestore();

      const deleteSpy = vi.spyOn(userService, "deleteUser").mockImplementation(() => {
        throw mockErr;
      });
      const res7 = await app.request(`/api/v1/admin/users/${userId}`, {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(res7.status).toBe(500);
      deleteSpy.mockRestore();

      // 2. auth.ts error routes
      const mockEmptyErr = new Error("");
      const loginSpy = vi.spyOn(authService, "login").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resAuth1 = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "error-login@test.local", password: PASSWORD }),
      });
      // An unexpected (non-auth) error is a 500 now, not a masked 401 (F-API-113).
      expect(resAuth1.status).toBe(500);
      loginSpy.mockRestore();
      // Unexpected errors (no statusCode) are a generic 500 on every auth route, not only on login.

      const getInviteSpy = vi.spyOn(authService, "getInvite").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resAuth2 = await app.request("/api/v1/auth/invite/some-token", { method: "GET" });
      expect(resAuth2.status).toBe(500);
      getInviteSpy.mockRestore();

      const redeemInviteSpy = vi.spyOn(authService, "redeemInvite").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resAuth3 = await app.request("/api/v1/auth/invite/some-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: PASSWORD }),
      });
      expect(resAuth3.status).toBe(500);
      redeemInviteSpy.mockRestore();

      const userCookie = await login(USER_EMAIL);

      const changePasswordSpy = vi.spyOn(authService, "changePassword").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resAuth4 = await app.request("/api/v1/auth/password", {
        method: "PATCH",
        headers: h(userCookie),
        body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "NewPassword456!" }),
      });
      expect(resAuth4.status).toBe(500);
      changePasswordSpy.mockRestore();

      const changePassword404Err = new Error("404");
      (changePassword404Err as any).statusCode = 404;
      const changePasswordSpy404 = vi
        .spyOn(authService, "changePassword")
        .mockImplementation(() => {
          throw changePassword404Err;
        });
      const resAuth4b = await app.request("/api/v1/auth/password", {
        method: "PATCH",
        headers: h(userCookie),
        body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "NewPassword456!" }),
      });
      expect(resAuth4b.status).toBe(404);
      changePasswordSpy404.mockRestore();

      const changePassword401Err = new Error("401");
      (changePassword401Err as any).statusCode = 401;
      const changePasswordSpy401 = vi
        .spyOn(authService, "changePassword")
        .mockImplementation(() => {
          throw changePassword401Err;
        });
      const resAuth4c = await app.request("/api/v1/auth/password", {
        method: "PATCH",
        headers: h(userCookie),
        body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "NewPassword456!" }),
      });
      expect(resAuth4c.status).toBe(401);
      changePasswordSpy401.mockRestore();

      const redeemResetSpy = vi.spyOn(authService, "redeemReset").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resAuth5 = await app.request("/api/v1/auth/reset/some-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: PASSWORD }),
      });
      expect(resAuth5.status).toBe(500);
      redeemResetSpy.mockRestore();

      // 3. invariants.ts error routes
      const createInvSpy = vi.spyOn(invariantService, "createInvariant").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resInv1 = await app.request("/api/v1/invariants", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({
          title: "Err Inv",
          statement: "Err",
          severity: "low",
          assertion: "A",
          failureIndicator: "B",
          referenceUrl: "https://example.com/err",
        }),
      });
      expect(resInv1.status).toBe(500);
      createInvSpy.mockRestore();

      const listInvSpy = vi.spyOn(invariantService, "listInvariants").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resInv2 = await app.request("/api/v1/invariants", { headers: h(adminCookie) });
      expect(resInv2.status).toBe(500);
      listInvSpy.mockRestore();

      const getInvSpy = vi.spyOn(invariantService, "getInvariant").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resInv3 = await app.request("/api/v1/invariants/some-id", { headers: h(adminCookie) });
      expect(resInv3.status).toBe(500);
      getInvSpy.mockRestore();

      const updateInvSpy = vi.spyOn(invariantService, "updateInvariant").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resInv4 = await app.request("/api/v1/invariants/some-id", {
        method: "PATCH",
        headers: h(adminCookie),
        body: JSON.stringify({ title: "Updated Title" }),
      });
      expect(resInv4.status).toBe(500);
      updateInvSpy.mockRestore();

      const changeStatusSpy = vi.spyOn(invariantService, "changeStatus").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resInv5 = await app.request("/api/v1/invariants/some-id/status", {
        method: "PATCH",
        headers: h(adminCookie),
        body: JSON.stringify({ status: "active" }),
      });
      expect(resInv5.status).toBe(500);
      changeStatusSpy.mockRestore();

      // 4. protocol.ts error routes
      const createProtSpy = vi
        .spyOn(protocolService, "createProtocolEntry")
        .mockImplementation(() => {
          throw mockEmptyErr;
        });
      const resProt1 = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ invariantId: "some-id", result: "passed" }),
      });
      expect(resProt1.status).toBe(500);
      createProtSpy.mockRestore();

      const createProt404Err = new Error("404");
      (createProt404Err as any).statusCode = 404;
      const createProt404Spy = vi
        .spyOn(protocolService, "createProtocolEntry")
        .mockImplementation(() => {
          throw createProt404Err;
        });
      const resProt1b = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: h(adminCookie),
        body: JSON.stringify({ invariantId: "some-id", result: "passed" }),
      });
      expect(resProt1b.status).toBe(404);
      createProt404Spy.mockRestore();

      const listProtSpy = vi
        .spyOn(protocolService, "listProtocolEntries")
        .mockImplementation(() => {
          throw mockEmptyErr;
        });
      const resProt2 = await app.request("/api/v1/protocol", { headers: h(adminCookie) });
      expect(resProt2.status).toBe(500);
      listProtSpy.mockRestore();

      const getProtSpy = vi.spyOn(protocolService, "getProtocolEntry").mockImplementation(() => {
        throw mockEmptyErr;
      });
      const resProt3 = await app.request("/api/v1/protocol/some-id", { headers: h(adminCookie) });
      expect(resProt3.status).toBe(500);
      getProtSpy.mockRestore();
    });
  });
});

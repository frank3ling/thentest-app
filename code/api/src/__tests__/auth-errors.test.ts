import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../db.js";
import { users, invites, systemLogs } from "../schema.js";
import * as argon2 from "argon2";
import { randomBytes, randomUUID, createHash } from "crypto";
import { eq, and } from "drizzle-orm";

/**
 * Error message & session tests.
 * Validates exact HTTP status codes and error messages for auth flows.
 * Covers: INV-AUTH-003 (session), REQ-AUTH-004 (login errors),
 *         REQ-AUTH-005 (lockout), REQ-UI-031 (session check).
 */

const ADMIN_EMAIL = "error-test-admin@test.local";
const PASSWORD = "ErrorTestPassword123!";
let adminCookie: string;
let adminId: string;

async function createTestUser(email: string, role: "admin" | "user" = "admin", isInitial = false) {
  const hash = await argon2.hash(PASSWORD);
  const id = randomBytes(16).toString("hex");
  db.insert(users)
    .values({
      id,
      email,
      passwordHash: hash,
      role,
      status: "active",
      failedLoginAttempts: 0,
      isInitialAdmin: isInitial,
      createdAt: new Date().toISOString(),
    })
    .run();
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

describe("Auth Error Messages", () => {
  beforeAll(async () => {
    adminId = await createTestUser(ADMIN_EMAIL, "admin", true);
    adminCookie = await login(ADMIN_EMAIL);
  });

  // --- GET /auth/me ---

  describe("GET /auth/me", () => {
    it("returns 200 with user data for valid session", async () => {
      const res = await app.request("/api/v1/auth/me", {
        headers: { Cookie: `session=${adminCookie}` },
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { id: string; email: string; role: string };
      expect(data.email).toBe(ADMIN_EMAIL);
      expect(data.role).toBe("admin");
      expect(data.id).toBe(adminId);
    });

    it("returns 401 without session cookie", async () => {
      const res = await app.request("/api/v1/auth/me");
      expect(res.status).toBe(401);
    });

    it("returns 401 with invalid session cookie", async () => {
      const res = await app.request("/api/v1/auth/me", {
        headers: { Cookie: "session=invalid-jwt-token" },
      });
      expect(res.status).toBe(401);
    });
  });

  // --- Login Errors ---

  describe("POST /auth/login", () => {
    it("returns 401 with 'Invalid credentials' for wrong email", async () => {
      const res = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "nonexistent@test.local", password: "anything-long" }),
      });
      expect(res.status).toBe(401);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Invalid credentials");
    });

    it("returns 401 with 'Invalid credentials' for wrong password", async () => {
      const res = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: ADMIN_EMAIL, password: "wrong-password-x" }),
      });
      expect(res.status).toBe(401);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Invalid credentials");
    });

    it("returns 400 for invalid body (missing fields)", async () => {
      const res = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(400);
    });

    it("returns 423 with Retry-After for locked account", async () => {
      const lockedEmail = "locked-user@test.local";
      const lockedId = await createTestUser(lockedEmail, "user");

      // Set user as locked
      db.update(users)
        .set({
          status: "locked",
          lockedUntil: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        })
        .where(eq(users.id, lockedId))
        .run();

      const res = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: lockedEmail, password: PASSWORD }),
      });
      expect(res.status).toBe(423);
      expect(res.headers.get("Retry-After")).toBe("900");
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Account locked");
    });

    it("returns 423 with Retry-After for locked account even with wrong password", async () => {
      const lockedEmail = "locked-wrong-pw@test.local";
      const lockedId = await createTestUser(lockedEmail, "user");

      // Set user as locked
      db.update(users)
        .set({
          status: "locked",
          lockedUntil: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        })
        .where(eq(users.id, lockedId))
        .run();

      const res = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: lockedEmail, password: "completely-wrong-password" }),
      });
      expect(res.status).toBe(423);
      expect(res.headers.get("Retry-After")).toBe("900");
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Account locked");
    });
  });

  // --- Invite Errors ---

  describe("POST /auth/invite/:token", () => {
    it("returns 410 with 'Invalid invite' for nonexistent token", async () => {
      const res = await app.request("/api/v1/auth/invite/nonexistent-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "ValidPass123!" }),
      });
      expect(res.status).toBe(410);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Invalid invite");
    });

    it("returns 410 with 'Invite already used' for redeemed token", async () => {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      db.insert(invites)
        .values({
          id: randomUUID(),
          email: "used-invite@test.local",
          tokenHash,
          createdBy: adminId,
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          usedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        })
        .run();

      const res = await app.request(`/api/v1/auth/invite/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "ValidPass123!" }),
      });
      expect(res.status).toBe(410);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Invite already used");
    });

    it("returns 410 with 'Invite expired' for expired token", async () => {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      db.insert(invites)
        .values({
          id: randomUUID(),
          email: "expired-invite@test.local",
          tokenHash,
          createdBy: adminId,
          expiresAt: new Date(Date.now() - 1000).toISOString(), // expired
          createdAt: new Date().toISOString(),
        })
        .run();

      const res = await app.request(`/api/v1/auth/invite/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "ValidPass123!" }),
      });
      expect(res.status).toBe(410);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Invite expired");
    });

    it("returns 400 for password too short", async () => {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      db.insert(invites)
        .values({
          id: randomUUID(),
          email: "short-pw@test.local",
          tokenHash,
          createdBy: adminId,
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          createdAt: new Date().toISOString(),
        })
        .run();

      const res = await app.request(`/api/v1/auth/invite/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "short" }),
      });
      expect(res.status).toBe(400);
    });
  });

  // --- Admin Endpoint Protection ---

  describe("Admin endpoints without auth", () => {
    it("GET /admin/users returns 401 without session", async () => {
      const res = await app.request("/api/v1/admin/users");
      expect(res.status).toBe(401);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Authentication required");
    });

    it("GET /admin/tokens returns 401 without session", async () => {
      const res = await app.request("/api/v1/admin/tokens");
      expect(res.status).toBe(401);
    });

    it("POST /admin/invites returns 401 without session", async () => {
      const res = await app.request("/api/v1/admin/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "test@test.com" }),
      });
      expect(res.status).toBe(401);
    });
  });

  // --- Admin Endpoint Authorization (user role) ---

  describe("Admin endpoints with non-admin user", () => {
    let userCookie: string;

    beforeAll(async () => {
      await createTestUser("regular-user@test.local", "user");
      userCookie = await login("regular-user@test.local");
    });

    it("GET /admin/users returns 403 for non-admin", async () => {
      const res = await app.request("/api/v1/admin/users", {
        headers: { Cookie: `session=${userCookie}` },
      });
      expect(res.status).toBe(403);
    });

    it("POST /admin/invites returns 403 for non-admin", async () => {
      const res = await app.request("/api/v1/admin/invites", {
        method: "POST",
        headers: h(userCookie),
        body: JSON.stringify({ email: "someone@test.com" }),
      });
      expect(res.status).toBe(403);
    });
  });

  // --- Delete Constraints ---

  describe("DELETE /admin/users/:id constraints", () => {
    it("returns 409 with 'Cannot delete initial admin' for initial admin", async () => {
      const res = await app.request(`/api/v1/admin/users/${adminId}`, {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(409);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Cannot delete initial admin");
    });

    it("returns 404 for non-existent user", async () => {
      const res = await app.request("/api/v1/admin/users/nonexistent-id", {
        method: "DELETE",
        headers: h(adminCookie),
      });
      expect(res.status).toBe(404);
    });
  });



  // --- Verify Invite Token & Bootstrap Email Override ---

  describe("GET /api/v1/auth/invite/:token and bootstrap email override", () => {
    it("returns invite metadata for valid token", async () => {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      db.insert(invites)
        .values({
          id: randomUUID(),
          email: "verify-invite@test.local",
          tokenHash,
          createdBy: adminId,
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          createdAt: new Date().toISOString(),
        })
        .run();

      const res = await app.request(`/api/v1/auth/invite/${token}`);
      expect(res.status).toBe(200);
      const data = (await res.json()) as { email: string; isBootstrap: boolean };
      expect(data.email).toBe("verify-invite@test.local");
      expect(data.isBootstrap).toBe(false);
    });

    it("identifies a bootstrap (system) invite", async () => {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      db.insert(invites)
        .values({
          id: randomUUID(),
          email: "setup@thentest.local",
          tokenHash,
          createdBy: "system",
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          createdAt: new Date().toISOString(),
        })
        .run();

      const res = await app.request(`/api/v1/auth/invite/${token}`);
      expect(res.status).toBe(200);
      const data = (await res.json()) as { email: string; isBootstrap: boolean };
      expect(data.email).toBe("setup@thentest.local");
      expect(data.isBootstrap).toBe(true);
    });

    it("allows email override when redeeming a system invite", async () => {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      db.insert(invites)
        .values({
          id: randomUUID(),
          email: "setup@thentest.local",
          tokenHash,
          createdBy: "system",
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          createdAt: new Date().toISOString(),
        })
        .run();

      const res = await app.request(`/api/v1/auth/invite/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: "SuperSecretPassword123!",
          email: "override-email@test.local",
        }),
      });
      expect(res.status).toBe(201);
      const data = (await res.json()) as { email: string; role: string };
      expect(data.email).toBe("override-email@test.local");
      expect(data.role).toBe("admin");

      // Verify the user is actually registered with the new email
      const user = db
        .select()
        .from(users)
        .where(eq(users.email, "override-email@test.local"))
        .get();
      expect(user).toBeDefined();
      expect(user?.role).toBe("admin");
      expect(user?.isInitialAdmin).toBe(true);
    });

    it("does not override email for normal invites", async () => {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      db.insert(invites)
        .values({
          id: randomUUID(),
          email: "normal-invite@test.local",
          tokenHash,
          createdBy: adminId,
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          createdAt: new Date().toISOString(),
        })
        .run();

      const res = await app.request(`/api/v1/auth/invite/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: "SuperSecretPassword123!",
          email: "override-attempt@test.local",
        }),
      });
      expect(res.status).toBe(201);
      const data = (await res.json()) as { email: string; role: string };
      // Email should NOT be overridden, it must remain the original invited email!
      expect(data.email).toBe("normal-invite@test.local");

      const user = db.select().from(users).where(eq(users.email, "normal-invite@test.local")).get();
      expect(user).toBeDefined();
      expect(user?.isInitialAdmin).toBe(false);

      const attemptedUser = db
        .select()
        .from(users)
        .where(eq(users.email, "override-attempt@test.local"))
        .get();
      expect(attemptedUser).toBeUndefined();
    });
  });

  describe("PATCH /api/v1/auth/password (Change Password & Audit Log)", () => {
    it("successfully changes password and logs event", async () => {
      const email = "pwd-change-test@test.local";
      const id = await createTestUser(email, "user");
      const cookie = await login(email);

      const res = await app.request("/api/v1/auth/password", {
        method: "PATCH",
        headers: h(cookie),
        body: JSON.stringify({
          currentPassword: PASSWORD,
          newPassword: "NewSecurePassword123!",
        }),
      });
      expect(res.status).toBe(200);

      // Verify log entry was created in system_logs
      const log = db
        .select()
        .from(systemLogs)
        .where(and(eq(systemLogs.action, "user.password-changed"), eq(systemLogs.actorId, id)))
        .get();
      expect(log).toBeDefined();
      expect(log?.actorId).toBe(id);
      expect(log?.actorEmail).toBe(email);
    });
  });

  describe("Global JSON Parse Error Handler", () => {
    it("returns 400 with 'Invalid JSON payload' when request contains malformed JSON", async () => {
      const res = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{ malformed json: ",
      });
      expect(res.status).toBe(400);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("Invalid JSON payload");
    });
  });
});

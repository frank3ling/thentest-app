import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";

/**
 * OWASP Auth Security Tests
 *
 * Tests cover:
 * - Brute-force lockout (A07:2021 - Identification and Authentication Failures)
 * - Credential stuffing responses (no user enumeration)
 * - Session management (token replay, cookie attributes)
 * - Privilege escalation (user → admin)
 * - Injection attempts in auth fields (A03:2021 - Injection)
 * - Password policy enforcement
 * - Missing auth on protected routes (A01:2021 - Broken Access Control)
 */

const TEST_EMAIL = "security@test.local";
const TEST_PASSWORD = "SecurePassword123!";

async function createTestUser(
  role: "admin" | "user" = "user",
  email = TEST_EMAIL,
  password = TEST_PASSWORD,
) {
  const hash = await argon2.hash(password);
  await db.insert(users).values({
    id: randomBytes(16).toString("hex"),
    email,
    passwordHash: hash,
    role,
    status: "active",
    failedLoginAttempts: 0,
    isInitialAdmin: role === "admin",
    createdAt: new Date().toISOString(),
  });
}

async function login(email = TEST_EMAIL, password = TEST_PASSWORD) {
  return app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

function getSessionCookie(res: Response): string | undefined {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return undefined;
  const match = setCookie.match(/session=([^;]+)/);
  return match?.[1];
}

describe("OWASP Auth Security Tests", () => {
  beforeAll(async () => {
    await createTestUser("admin", "admin@security.test", TEST_PASSWORD);
    await createTestUser("user", TEST_EMAIL, TEST_PASSWORD);
  });

  describe("A07 - Brute Force / Account Lockout", () => {
    it("locks account after 10 failed attempts", async () => {
      const email = "bruteforce@test.local";
      await createTestUser("user", email, TEST_PASSWORD);

      for (let i = 0; i < 10; i++) {
        const res = await login(email, "wrong-password");
        expect(res.status).toBe(401);
      }

      // 11th wrong attempt now returns 423 (INV-AUTH-013: lock status is revealed on wrong password to prevent brute force)
      const lockedRes = await login(email, "wrong-password");
      expect(lockedRes.status).toBe(423);
      expect(lockedRes.headers.get("Retry-After")).toBeTruthy();

      // Correct password on locked account also returns 423 with Retry-After
      const correctRes = await login(email, TEST_PASSWORD);
      expect(correctRes.status).toBe(423);
      expect(correctRes.headers.get("Retry-After")).toBeTruthy();
    });

    it("immediately rejects active session when user is locked", async () => {
      const email = "lockactive@test.local";
      await createTestUser("user", email, TEST_PASSWORD);

      // Login to get session
      const loginRes = await login(email, TEST_PASSWORD);
      expect(loginRes.status).toBe(200);
      const cookie = loginRes.headers.get("set-cookie") || "";
      const userId = ((await loginRes.json()) as Record<string, unknown>).id;

      // Session works
      const okRes = await app.request("/api/v1/invariants", {
        headers: { Cookie: cookie },
      });
      expect(okRes.status).toBe(200);

      // Admin locks the user
      const adminLogin = await login("admin@security.test", TEST_PASSWORD);
      const adminCookie = adminLogin.headers.get("set-cookie") || "";
      const lockRes = await app.request(`/api/v1/admin/users/${userId}/lock`, {
        method: "PATCH",
        headers: { Cookie: adminCookie },
      });
      expect(lockRes.status).toBe(200);

      // Session is now rejected immediately
      const blockedRes = await app.request("/api/v1/invariants", {
        headers: { Cookie: cookie },
      });
      expect(blockedRes.status).toBe(401);
    });

    it("returns same error for invalid user and invalid password", async () => {
      const invalidUserRes = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "nonexistent@test.local", password: "anything-long" }),
      });

      const invalidPassRes = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: TEST_EMAIL, password: "wrongpassword1" }),
      });

      // Must not leak whether user exists
      expect(invalidUserRes.status).toBe(invalidPassRes.status);
      const body1 = (await invalidUserRes.json()) as { error: string };
      const body2 = (await invalidPassRes.json()) as { error: string };
      expect(body1.error).toBe(body2.error);
    });
  });

  describe("A01 - Broken Access Control", () => {
    it("rejects unauthenticated access to protected routes", async () => {
      const routes = [
        "/api/v1/invariants",
        "/api/v1/protocol",
        "/api/v1/admin/users",
        "/api/v1/admin/invites",
        "/api/v1/admin/tokens",
      ];

      for (const route of routes) {
        const res = await app.request(route);
        expect(res.status, `${route} should be 401`).toBe(401);
      }
    });

    it("rejects user-role access to admin endpoints", async () => {
      const loginRes = await login(TEST_EMAIL, TEST_PASSWORD);
      const cookie = getSessionCookie(loginRes);
      expect(cookie).toBeDefined();

      const adminRoutes = [
        { path: "/api/v1/admin/invites", method: "POST" },
        { path: "/api/v1/admin/tokens", method: "POST" },
        { path: "/api/v1/admin/tokens", method: "GET" },
        { path: "/api/v1/admin/users", method: "GET" },
      ];

      for (const { path, method } of adminRoutes) {
        const res = await app.request(path, {
          method,
          headers: {
            Cookie: `session=${cookie}`,
            "Content-Type": "application/json",
          },
          body: method === "POST" ? JSON.stringify({}) : undefined,
        });
        expect(res.status, `${method} ${path} should be 403`).toBe(403);
      }
    });

    it("prevents system token from status transitions (HITL)", async () => {
      // Login as admin, create a system token
      const adminLogin = await login("admin@security.test", TEST_PASSWORD);
      const adminCookie = getSessionCookie(adminLogin);

      const tokenRes = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: {
          Cookie: `session=${adminCookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "test-token" }),
      });
      expect(tokenRes.status).toBe(201);
      const tokenBody = (await tokenRes.json()) as { token: string };
      const token = tokenBody.token;

      // Create an invariant using system token
      const createRes = await app.request("/api/v1/invariants", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: "Test Invariant",
          statement: "Test statement for security",
          severity: "low",
          assertion: "Must hold",
          failureIndicator: "Does not hold",
          referenceUrl: "https://example.com/test",
        }),
      });
      expect(createRes.status).toBe(201);
      const inv = (await createRes.json()) as { id: string };

      // Try status transition with token — should be blocked
      const transRes = await app.request(`/api/v1/invariants/${inv.id}/status`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "active" }),
      });
      expect(transRes.status).toBe(403);
    });
  });

  describe("A03 - Injection", () => {
    it("rejects SQL injection in email field", async () => {
      const payloads = [
        "admin'--@test.local",
        "' OR '1'='1' --",
        "admin@test.local'; DROP TABLE users;--",
        '" OR 1=1 --',
      ];

      for (const email of payloads) {
        const res = await app.request("/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password: "anything" }),
        });
        // Should either be 400 (validation) or 401 (not found) — never 500
        expect(res.status, `Injection payload should not crash: ${email}`).toBeLessThan(500);
      }
    });

    it("rejects NoSQL/object injection in login body", async () => {
      const res = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: { $gt: "" },
          password: { $gt: "" },
        }),
      });
      expect(res.status).toBeLessThan(500);
    });
  });

  describe("A07 - Password Policy", () => {
    it("rejects passwords shorter than 10 characters on invite redeem", async () => {
      // Login as admin, create a system token
      const adminLogin = await login("admin@security.test", TEST_PASSWORD);
      const adminCookie = getSessionCookie(adminLogin);

      const inviteRes = await app.request("/api/v1/admin/invites", {
        method: "POST",
        headers: {
          Cookie: `session=${adminCookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: "newuser@security.test" }),
      });
      expect(inviteRes.status).toBe(201);
      const { token: inviteToken } = (await inviteRes.json()) as { token: string };

      // Try short password
      const redeemRes = await app.request(`/api/v1/auth/invite/${inviteToken}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "short" }),
      });
      expect(redeemRes.status).toBe(400);
    });
  });

  describe("Session Management", () => {
    // auth.md § Login (F-DOC-015): outside production no Secure, so plain-HTTP local use works.
    it("session cookie has HttpOnly and SameSite, and no Secure outside production", async () => {
      expect(process.env.NODE_ENV).not.toBe("production");
      const res = await login(TEST_EMAIL, TEST_PASSWORD);
      const setCookieHeader = res.headers.get("set-cookie") ?? "";

      expect(setCookieHeader).toContain("HttpOnly");
      expect(setCookieHeader).toMatch(/SameSite=Strict/i);
      expect(setCookieHeader).not.toMatch(/;\s*Secure/i);
    });

    // INV-COMPL-007 (F-API-180): in production the session cookie is Secure as well.
    it("session cookie is Secure when NODE_ENV=production (INV-COMPL-007)", async () => {
      const previous = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try {
        const res = await login(TEST_EMAIL, TEST_PASSWORD);
        expect(res.status).toBe(200);
        const setCookieHeader = res.headers.get("set-cookie") ?? "";
        expect(setCookieHeader).toMatch(/;\s*Secure/i);
        expect(setCookieHeader).toContain("HttpOnly");
        expect(setCookieHeader).toMatch(/SameSite=Strict/i);
      } finally {
        process.env.NODE_ENV = previous;
      }
    });

    it("logout clears the session cookie in the browser (REQ-AUTH-021)", async () => {
      const loginRes = await login(TEST_EMAIL, TEST_PASSWORD);
      const cookie = getSessionCookie(loginRes);

      const logoutRes = await app.request("/api/v1/auth/logout", {
        method: "POST",
        headers: { Cookie: `session=${cookie}` },
      });

      // Check cookie is cleared
      const setCookieHeader = logoutRes.headers.get("set-cookie") ?? "";
      expect(setCookieHeader).toMatch(/session=.*(?:Max-Age=0|expires=.*1970)/i);
    });

    // REQ-AUTH-021 (PR-123, Option A) — logout is browser-side only: a cookie copied
    // before the logout stays valid until it expires. Ending all sessions is
    // REQ-AUTH-022 (password change) or DELETE /admin/users/:id/sessions.
    it("a cookie copied before logout stays valid until it expires (REQ-AUTH-021)", async () => {
      const loginRes = await login(TEST_EMAIL, TEST_PASSWORD);
      const cookie = getSessionCookie(loginRes);
      await app.request("/api/v1/auth/logout", {
        method: "POST",
        headers: { Cookie: `session=${cookie}` },
      });
      const after = await app.request("/api/v1/auth/me", {
        headers: { Cookie: `session=${cookie}` },
      });
      expect(after.status).toBe(200);
    });

    it("rejects tampered JWT tokens", async () => {
      const loginRes = await login(TEST_EMAIL, TEST_PASSWORD);
      const cookie = getSessionCookie(loginRes);
      expect(cookie).toBeDefined();

      // Tamper with the token (modify a character in the payload section to invalidate signature)
      const parts = (cookie as string).split(".");
      expect(parts.length).toBe(3);
      parts[1] = parts[1].slice(0, -1) + (parts[1].slice(-1) === "a" ? "b" : "a");
      const tampered = parts.join(".");

      const res = await app.request("/api/v1/invariants", {
        method: "GET",
        headers: { Cookie: `session=${tampered}` },
      });
      expect(res.status).toBe(401);
    });

    it("rejects expired tokens", async () => {
      // Use a manually crafted expired token — in reality this would need
      // time manipulation; here we just test that a random string fails.
      // Structurally JWT-shaped (header.payload.sig) but not a real credential:
      // the "signature" segment is the literal string "invalid", never actually
      // signed with any key — Semgrep's JWT-detection rule pattern-matches the
      // shape, not cryptographic validity.
      const res = await app.request("/api/v1/invariants", {
        method: "GET",
        // nosemgrep: generic.secrets.security.detected-jwt-token.detected-jwt-token
        headers: { Cookie: "session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0IiwiZXhwIjoxfQ.invalid" },
      });
      expect(res.status).toBe(401);
    });
  });

  describe("A04 - Insecure Design (Privilege Escalation)", () => {
    it("user cannot change own role via direct request", async () => {
      const loginRes = await login(TEST_EMAIL, TEST_PASSWORD);
      const cookie = getSessionCookie(loginRes);

      // Try to access role change endpoint (admin-only)
      const user = await db
        .select()
        .from(users)
        .where(eq(users.email, TEST_EMAIL))
        .then((r) => r[0]);
      const res = await app.request(`/api/v1/admin/users/${(user as { id: string }).id}/role`, {
        method: "PATCH",
        headers: {
          Cookie: `session=${cookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ role: "admin" }),
      });
      expect(res.status).toBe(403);
    });
  });

  describe("Security Headers", () => {
    it("does not expose server version in error responses", async () => {
      const res = await app.request("/api/v1/nonexistent");
      const headers = Object.fromEntries(res.headers.entries());
      expect(headers["x-powered-by"]).toBeUndefined();
      expect(headers["server"]).toBeUndefined();
    });

    it("returns expected security headers on requests (F-API-081)", async () => {
      const res = await app.request("/api/v1/health");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
      expect(res.headers.get("X-Frame-Options")).toBe("DENY");
      expect(res.headers.get("Strict-Transport-Security")).toContain("max-age=");
      expect(res.headers.get("Content-Security-Policy")).toBeDefined();
    });

    it("respects CORS origin header when CORS_ORIGIN is configured (F-API-081)", async () => {
      const originalOrigin = process.env.CORS_ORIGIN;
      process.env.CORS_ORIGIN = "http://localhost:5173";

      try {
        const res = await app.request("/api/v1/health", {
          method: "OPTIONS",
          headers: {
            Origin: "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
          },
        });

        expect(res.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5173");
        expect(res.headers.get("Access-Control-Allow-Credentials")).toBe("true");
      } finally {
        process.env.CORS_ORIGIN = originalOrigin;
      }
    });
  });

  describe("System Token Survival (F-API-080)", () => {
    it("retains validity of system token after creator admin is deleted", async () => {
      const email = "temp-admin-survival@test.local";
      const password = "TempPassword123!";

      // 1. Create a temporary admin (isInitialAdmin = false, so it can be deleted)
      const hash = await argon2.hash(password);
      const tempAdminId = randomBytes(16).toString("hex");
      await db.insert(users).values({
        id: tempAdminId,
        email,
        passwordHash: hash,
        role: "admin",
        status: "active",
        failedLoginAttempts: 0,
        isInitialAdmin: false,
        createdAt: new Date().toISOString(),
      });

      // 2. Log in as temp admin to create a system token
      const loginRes = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const cookie = getSessionCookie(loginRes);
      expect(cookie).toBeDefined();

      const tokenRes = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: {
          Cookie: `session=${cookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "survivor-token" }),
      });
      expect(tokenRes.status).toBe(201);
      const { token } = (await tokenRes.json()) as { token: string };

      // 3. Delete the temp admin using main admin
      const mainAdminLogin = await login("admin@security.test", TEST_PASSWORD);
      const mainAdminCookie = getSessionCookie(mainAdminLogin);

      const deleteRes = await app.request(`/api/v1/admin/users/${tempAdminId}`, {
        method: "DELETE",
        headers: { Cookie: `session=${mainAdminCookie}` },
      });
      expect(deleteRes.status).toBe(200);

      // 4. Verify system token still works for API requests
      const testRes = await app.request("/api/v1/invariants", {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(testRes.status).toBe(200);

      // 5. Verify system token also works for MCP requests (F-API-082)
      // An invalid token must still return 401
      const mcpInvalidRes = await app.request("/mcp", {
        method: "POST",
        headers: {
          Authorization: "Bearer invalid-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });
      expect(mcpInvalidRes.status).toBe(401);

      // The survivor token should pass authentication and reach the MCP transport layer,
      // which returns 406 (Not Acceptable) because it is a raw POST request without a valid SSE context.
      const mcpRes = await app.request("/mcp", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });
      expect(mcpRes.status).toBe(406);
    });
  });
});

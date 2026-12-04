import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { SignJWT } from "jose";
import { randomBytes, randomUUID, createHash } from "crypto";
import * as argon2 from "argon2";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users, systemTokens } from "../persistence/tables.js";
import { getJwtSecret } from "../services/jwt.service.js";
import { getClientIp } from "./auth.middleware.js";

/**
 * F-API-157 — session payload checks, session error paths, system-token error paths and
 * client-IP resolution in auth.middleware.ts (INV-AUTH-003). Found as surviving mutants in
 * the first mutation run (PR-116).
 */

const PROTECTED = "/api/v1/invariants";
let adminId = "";

async function sign(claims: Record<string, unknown>, expiresIn = "1h") {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getJwtSecret());
}

async function requestWithCookie(token: string) {
  return app.request(PROTECTED, { headers: { Cookie: `session=${token}` } });
}

async function requestWithBearer(token: string) {
  return app.request(PROTECTED, { headers: { Authorization: `Bearer ${token}` } });
}

describe("F-API-157: auth middleware", () => {
  beforeAll(async () => {
    adminId = randomBytes(16).toString("hex");
    await db.insert(users).values({
      id: adminId,
      email: "middleware-admin@test.local",
      passwordHash: await argon2.hash("MiddlewareAdmin123!"),
      role: "admin",
      status: "active",
      failedLoginAttempts: 0,
      isInitialAdmin: false,
      createdAt: new Date().toISOString(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("session payload (INV-AUTH-003)", () => {
    it("accepts a correctly signed session token (control)", async () => {
      const token = await sign({ sub: adminId, role: "admin", type: "session", sessionVersion: 0 });
      expect((await requestWithCookie(token)).status).toBe(200);
    });

    it.each([
      [
        "a type other than session",
        { sub: "SUB", role: "admin", type: "invite", sessionVersion: 0 },
      ],
      ["no subject", { role: "admin", type: "session", sessionVersion: 0 }],
      ["no role", { sub: "SUB", type: "session", sessionVersion: 0 }],
    ])("rejects a validly signed token with %s", async (_label, claims) => {
      const resolved = Object.fromEntries(
        Object.entries(claims).map(([k, v]) => [k, v === "SUB" ? adminId : v]),
      );
      const res = await requestWithCookie(await sign(resolved));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Invalid session" });
    });
  });

  describe("session error paths", () => {
    it("rejects an expired session without logging it as a failure", async () => {
      const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
      const expired = await new SignJWT({ sub: adminId, role: "admin", type: "session" })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
        .sign(getJwtSecret());

      const res = await requestWithCookie(expired);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Invalid or expired session" });
      expect(errorLog).not.toHaveBeenCalled();
    });

    it("rejects a forged session and logs the verification failure", async () => {
      const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
      const forged = await new SignJWT({ sub: adminId, role: "admin", type: "session" })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode("a-different-secret-that-is-at-least-32-chars"));

      const res = await requestWithCookie(forged);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Invalid or expired session" });
      expect(errorLog).toHaveBeenCalledWith(
        "[auth] Session verification failed:",
        expect.anything(),
      );
    });
  });

  describe("system token error paths", () => {
    async function insertToken(fields: { expiresAt?: string | null }) {
      const value = randomBytes(24).toString("hex");
      await db.insert(systemTokens).values({
        id: randomUUID(),
        name: "middleware-test-token",
        tokenHash: createHash("sha256").update(value).digest("hex"),
        tokenSuffix: value.slice(-4),
        createdBy: adminId,
        expiresAt: fields.expiresAt ?? null,
        createdAt: new Date().toISOString(),
      });
      return value;
    }

    it("accepts a valid system token (control)", async () => {
      const value = await insertToken({});
      expect((await requestWithBearer(value)).status).toBe(200);
    });

    it("rejects an unknown token with the service's status and message", async () => {
      const res = await requestWithBearer("not-a-real-token");
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Invalid token" });
    });

    it("passes the specific reason through for an expired token", async () => {
      const value = await insertToken({ expiresAt: new Date(Date.now() - 60_000).toISOString() });
      const res = await requestWithBearer(value);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Token expired" });
    });
  });

  // F-API-199: surviving mutants of the second full mutation run (2026-12-04).
  describe("F-API-199: credentials, guards and the system-token context", () => {
    async function insertToken(name: string) {
      const value = randomBytes(24).toString("hex");
      const id = randomUUID();
      await db.insert(systemTokens).values({
        id,
        name,
        tokenHash: createHash("sha256").update(value).digest("hex"),
        tokenSuffix: value.slice(-4),
        createdBy: adminId,
        expiresAt: null,
        createdAt: new Date().toISOString(),
      });
      return { id, value };
    }

    it("an Authorization header that is not Bearer is no credential", async () => {
      const res = await app.request(PROTECTED, { headers: { Authorization: "Basic YTpi" } });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Authentication required" });
    });

    it("requireAdmin answers a system token with 403 and its own message", async () => {
      const { value } = await insertToken("f199-admin-route");
      const res = await app.request("/api/v1/admin/users", {
        headers: { Authorization: `Bearer ${value}` },
      });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "Admin access required" });
    });

    it("INV-AUTH-009: requireSession stops a system token before the status route runs", async () => {
      const { value } = await insertToken("f199-status-route");
      const res = await app.request(`${PROTECTED}/${randomUUID()}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${value}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "active" }),
      });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "Status transitions require user session" });
    });

    it("a system token acts as token:<id>, marked as AI", async () => {
      const { id, value } = await insertToken("f199-create");
      const res = await app.request(PROTECTED, {
        method: "POST",
        headers: { Authorization: `Bearer ${value}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "F-API-199 token context",
          statement: "s",
          severity: "low",
          assertion: "a",
          failureIndicator: "f",
          referenceUrl: "https://example.com/f199",
        }),
      });
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({ createdBy: `token:${id}`, source: "ai" });
    });

    it("a session of a locked user is rejected with 'Account locked'", async () => {
      const id = randomBytes(16).toString("hex");
      await db.insert(users).values({
        id,
        email: `f199-locked-${id.slice(0, 8)}@test.local`,
        passwordHash: "x",
        role: "admin",
        status: "locked",
        lockedUntil: new Date(Date.now() + 3600_000).toISOString(),
        failedLoginAttempts: 10,
        isInitialAdmin: false,
        createdAt: new Date().toISOString(),
      });
      const token = await sign({ sub: id, role: "admin", type: "session", sessionVersion: 0 });
      const res = await requestWithCookie(token);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Account locked" });
    });

    it("a session from before a password change is rejected with 'Session invalidated'", async () => {
      const token = await sign({ sub: adminId, role: "admin", type: "session", sessionVersion: 7 });
      const res = await requestWithCookie(token);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Session invalidated" });
    });
  });

  describe("getClientIp (F-API-102)", () => {
    const original = process.env.TRUST_PROXY;
    afterEach(() => {
      if (original === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = original;
    });

    function ctx(forwardedFor: string | undefined, remoteAddress: string | undefined) {
      return {
        req: { header: (name: string) => (name === "x-forwarded-for" ? forwardedFor : undefined) },
        env: remoteAddress === undefined ? undefined : { incoming: { socket: { remoteAddress } } },
      };
    }

    it("ignores X-Forwarded-For unless TRUST_PROXY=true", () => {
      delete process.env.TRUST_PROXY;
      expect(getClientIp(ctx("203.0.113.7", "10.0.0.1"))).toBe("10.0.0.1");
    });

    it("uses the rightmost X-Forwarded-For entry behind a trusted proxy (INV-AUTH-026)", () => {
      process.env.TRUST_PROXY = "true";
      // The client sets the left entry; our proxy appends the address it saw on the right.
      expect(getClientIp(ctx(" 203.0.113.7 , 10.0.0.2 ", "10.0.0.1"))).toBe("10.0.0.2");
    });

    it("a client-set X-Forwarded-For entry cannot choose the IP (INV-AUTH-026)", () => {
      process.env.TRUST_PROXY = "true";
      expect(getClientIp(ctx("1.2.3.4, 198.51.100.9", "10.0.0.1"))).toBe("198.51.100.9");
      expect(getClientIp(ctx("5.6.7.8, 198.51.100.9", "10.0.0.1"))).toBe("198.51.100.9");
    });

    it("takes the single entry from a proxy that overwrites the header (INV-AUTH-026)", () => {
      process.env.TRUST_PROXY = "true";
      expect(getClientIp(ctx("203.0.113.7", "10.0.0.1"))).toBe("203.0.113.7");
    });

    it("falls back to the socket address when the trusted proxy sends no header", () => {
      process.env.TRUST_PROXY = "true";
      expect(getClientIp(ctx(undefined, "10.0.0.1"))).toBe("10.0.0.1");
    });

    it.each(["1.2.3.4, not-an-ip", "a, ", "203.0.113.7, 999.1.1.1", "x"])(
      "INV-AUTH-027: a rightmost entry %j that is no IP address falls back to the socket",
      (header) => {
        process.env.TRUST_PROXY = "true";
        expect(getClientIp(ctx(header, "10.0.0.1"))).toBe("10.0.0.1");
      },
    );

    it("INV-AUTH-027: a valid IPv6 rightmost entry is the client IP", () => {
      process.env.TRUST_PROXY = "true";
      expect(getClientIp(ctx("1.2.3.4, 2001:db8::7", "10.0.0.1"))).toBe("2001:db8::7");
    });

    it("returns null when no address is known", () => {
      delete process.env.TRUST_PROXY;
      expect(getClientIp(ctx(undefined, undefined))).toBeNull();
    });
  });
});

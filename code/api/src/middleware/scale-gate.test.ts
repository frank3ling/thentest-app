import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users, invariants, protocolEntries, systemLogs } from "../persistence/tables.js";
import { licenseService } from "../services/license.service.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";
import * as jose from "jose";
import fs from "node:fs";

const ADMIN_EMAIL = "scale-test-admin@test.local";
const PASSWORD = "ScaleTestPassword123!";
let adminCookie: string;

async function setupAdmin() {
  const hash = await argon2.hash(PASSWORD);
  await db.insert(users).values({
    id: randomBytes(16).toString("hex"),
    email: ADMIN_EMAIL,
    passwordHash: hash,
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
  const setCookie = res.headers.get("set-cookie") ?? "";
  const match = setCookie.match(/session=([^;]+)/);
  adminCookie = match?.[1] ?? "";
}

function authHeaders(extra: Record<string, string> = {}) {
  return {
    Cookie: `session=${adminCookie}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function createInvariant(title: string): Promise<Response> {
  return app.request("/api/v1/invariants", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      title,
      statement: "System must do X",
      severity: "medium",
      assertion: "X is true",
      failureIndicator: "X is false",
      referenceUrl: "https://example.com/test",
    }),
  });
}

describe("Scale Gate & Licensing Tests", () => {
  beforeAll(async () => {
    // Clean tables
    await db.delete(protocolEntries);
    await db.delete(invariants);
    await db.delete(users);
    await setupAdmin();
  });

  afterEach(async () => {
    // Restore mocks and clean data tables
    vi.restoreAllMocks();
    licenseService.resetCache();
    await db.delete(protocolEntries);
    await db.delete(invariants);
  });

  describe("Scale Gate - Active Invariant Limit", () => {
    it("rejects creation when active invariant limit is reached on Free", async () => {
      // Mock active invariant limit to 2
      vi.spyOn(licenseService, "getMaxActiveInvariants").mockReturnValue(2);

      const res1 = await createInvariant("Inv 1");
      expect(res1.status).toBe(201);
      const inv1 = (await res1.json()) as any;

      const res2 = await createInvariant("Inv 2");
      expect(res2.status).toBe(201);

      // 3rd invariant should be gated
      const res3 = await createInvariant("Inv 3");
      expect(res3.status).toBe(402);
      const err = (await res3.json()) as any;
      expect(err.error).toContain("maxActiveInvariants");

      // Archiving inv1 should free a slot
      await app.request(`/api/v1/invariants/${inv1.id}/status`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ status: "archived" }),
      });

      // Now 3rd creation succeeds
      const res3Retry = await createInvariant("Inv 3");
      expect(res3Retry.status).toBe(201);
    });

    it("allows unlimited creation when Pro license is active", async () => {
      vi.spyOn(licenseService, "getMaxActiveInvariants").mockReturnValue(Infinity);

      const res1 = await createInvariant("Inv A");
      expect(res1.status).toBe(201);
      const res2 = await createInvariant("Inv B");
      expect(res2.status).toBe(201);
      const res3 = await createInvariant("Inv C");
      expect(res3.status).toBe(201);
    });
  });

  describe("Scale Gate - Protocol Volume Limit", () => {
    it("rejects protocol entry creation when rolling window limit is reached on Free", async () => {
      vi.spyOn(licenseService, "getMaxProtocolsPerWindow").mockReturnValue(2);

      const res = await createInvariant("Inv Base");
      const inv = (await res.json()) as any;

      // Write 2 protocols
      const p1 = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ invariantId: inv.id, result: "passed" }),
      });
      expect(p1.status).toBe(201);

      const p2 = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ invariantId: inv.id, result: "passed" }),
      });
      expect(p2.status).toBe(201);

      // 3rd should be gated
      const p3 = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ invariantId: inv.id, result: "passed" }),
      });
      expect(p3.status).toBe(402);
      const err = (await p3.json()) as any;
      expect(err.error).toContain("maxProtocolsPerWindow");
    });
  });

  describe("Feature Gate - Premium Capabilities (Audit Log Gating)", () => {
    beforeEach(async () => {
      await db.delete(systemLogs);
      // Insert test log entries
      await db.insert(systemLogs).values([
        {
          id: "log-user-invite",
          action: "user.invited",
          actorId: "actor-1",
          actorEmail: "admin@test.local",
          createdAt: new Date().toISOString(),
        },
        {
          id: "log-invariant-create",
          action: "invariant.created",
          actorId: "actor-1",
          actorEmail: "admin@test.local",
          createdAt: new Date().toISOString(),
        },
      ]);
    });

    it("filters out invariant-related logs on Free tier", async () => {
      vi.spyOn(licenseService, "isFeatureAllowed").mockReturnValue(false);

      const res = await app.request("/api/v1/admin/system-log", {
        method: "GET",
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { data: any[] };

      const actions = body.data.map((item) => item.action);
      expect(actions).toContain("user.invited");
      expect(actions).not.toContain("invariant.created");
    });

    it("returns all audit logs on Pro tier", async () => {
      vi.spyOn(licenseService, "isFeatureAllowed").mockReturnValue(true);

      const res = await app.request("/api/v1/admin/system-log", {
        method: "GET",
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { data: any[] };

      const actions = body.data.map((item) => item.action);
      expect(actions).toContain("user.invited");
      expect(actions).toContain("invariant.created");
    });
  });

  describe("JWT Verification & Expiry Degradation", () => {
    let testPrivateKey: any;
    let testPublicKeyPem: string;
    const testKid = "test-key-2026";
    const testLicensePath = "./data/test-license-jwt.tmp";

    beforeAll(async () => {
      const { publicKey, privateKey } = await jose.generateKeyPair("RS256", {
        modulusLength: 2048,
        extractable: true,
      });
      testPrivateKey = privateKey;
      testPublicKeyPem = await jose.exportSPKI(publicKey);
    });

    afterEach(() => {
      if (fs.existsSync(testLicensePath)) {
        fs.unlinkSync(testLicensePath);
      }
      delete process.env.LICENSE_FILE_PATH;
    });

    it("verifies a valid signed JWT and sets Pro claims", async () => {
      licenseService.setTestPublicKey(testKid, testPublicKeyPem);

      // Sign test token
      const jwt = await new jose.SignJWT({
        tier: "pro",
        customerName: "Test Enterprise LLC",
        maxActiveInvariants: 500,
        maxProtocolsPerWindow: 10000,
      })
        .setProtectedHeader({ alg: "RS256", kid: testKid })
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(testPrivateKey);

      fs.writeFileSync(testLicensePath, jwt, "utf-8");
      process.env.LICENSE_FILE_PATH = testLicensePath;

      const claims = await licenseService.loadLicense();
      expect(claims.tier).toBe("pro");
      expect(claims.customerName).toBe("Test Enterprise LLC");
      expect(claims.maxActiveInvariants).toBe(500);
      expect(claims.maxProtocolsPerWindow).toBe(10000);
      expect(licenseService.getMaxActiveInvariants()).toBe(500);
      expect(licenseService.isFeatureAllowed("pro")).toBe(true);
    });

    it("falls back to Free limits if JWT is expired", async () => {
      licenseService.setTestPublicKey(testKid, testPublicKeyPem);

      // Sign expired token
      const jwt = await new jose.SignJWT({
        tier: "pro",
        customerName: "Expired Inc.",
      })
        .setProtectedHeader({ alg: "RS256", kid: testKid })
        .setIssuedAt()
        .setExpirationTime("-1s") // already expired
        .sign(testPrivateKey);

      fs.writeFileSync(testLicensePath, jwt, "utf-8");
      process.env.LICENSE_FILE_PATH = testLicensePath;

      const claims = await licenseService.loadLicense();
      expect(claims.tier).toBe("free");
      expect(claims.expired).toBe(true);
      expect(licenseService.getMaxActiveInvariants()).toBe(50);
      expect(licenseService.getMaxProtocolsPerWindow()).toBe(2000);
      expect(licenseService.isFeatureAllowed("pro")).toBe(false);
    });

    it("falls back to Free if JWT signature is tampered", async () => {
      licenseService.setTestPublicKey(testKid, testPublicKeyPem);

      const jwt = await new jose.SignJWT({
        tier: "pro",
        customerName: "Target Corp",
      })
        .setProtectedHeader({ alg: "RS256", kid: testKid })
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(testPrivateKey);

      // Tamper with the signature by adding corrupt characters at the end
      const tamperedJwt = jwt + "invalidSignatureAppendxyz123";

      fs.writeFileSync(testLicensePath, tamperedJwt, "utf-8");
      process.env.LICENSE_FILE_PATH = testLicensePath;

      const claims = await licenseService.loadLicense();
      expect(claims.tier).toBe("free");
      expect(licenseService.getMaxActiveInvariants()).toBe(50);
      expect(licenseService.isFeatureAllowed("pro")).toBe(false);
    });

    it("end-to-end integration: enforces limits defined in a real license file without mocking", async () => {
      licenseService.setTestPublicKey(testKid, testPublicKeyPem);

      // Sign a Pro token with a low active invariants limit of 3
      const jwt = await new jose.SignJWT({
        tier: "pro",
        customerName: "Integration Corp",
        maxActiveInvariants: 3,
        maxProtocolsPerWindow: 10,
      })
        .setProtectedHeader({ alg: "RS256", kid: testKid })
        .setIssuedAt()
        .setExpirationTime("10m")
        .sign(testPrivateKey);

      fs.writeFileSync(testLicensePath, jwt, "utf-8");
      process.env.LICENSE_FILE_PATH = testLicensePath;

      // Load the license dynamically into the service
      await licenseService.loadLicense();

      // Create 3 invariants -> should succeed (201)
      const res1 = await createInvariant("Integration Inv 1");
      expect(res1.status).toBe(201);
      const res2 = await createInvariant("Integration Inv 2");
      expect(res2.status).toBe(201);
      const res3 = await createInvariant("Integration Inv 3");
      expect(res3.status).toBe(201);

      // 4th invariant -> should fail (402) because limit is 3 from the real license JWT
      const res4 = await createInvariant("Integration Inv 4");
      expect(res4.status).toBe(402);
      const err = (await res4.json()) as { error: string };
      expect(err.error).toContain("maxActiveInvariants");
    });
  });
});

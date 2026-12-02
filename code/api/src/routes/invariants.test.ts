import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";

/**
 * Invariant Verification Tests
 *
 * Verifies the system's own invariants hold:
 * - State machine transitions
 * - Immutable fields
 * - Append-only protocol
 * - Source marking
 * - HITL (Human-in-the-Loop) constraints
 * - Denormalization correctness
 */

const ADMIN_EMAIL = "inv-test-admin@test.local";
const PASSWORD = "InvTestPassword123!";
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

async function createInvariant(
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; status: string }> {
  const res = await app.request("/api/v1/invariants", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      title: "Test Invariant",
      statement: "System must do X",
      severity: "medium",
      assertion: "X is true",
      failureIndicator: "X is false",
      referenceUrl: "https://example.com/test",
      ...overrides,
    }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; status: string };
}

async function transitionTo(id: string, status: string) {
  return app.request(`/api/v1/invariants/${id}/status`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ status }),
  });
}

describe("Invariant Verification Tests", () => {
  beforeAll(async () => {
    await setupAdmin();
  });

  // Scenarios of invariant-management.md § Create Invariant over REST.
  describe("Create (INV-MGMT-001, INV-MGMT-002, INV-MGMT-007)", () => {
    const validBody = {
      title: "API responds < 200ms",
      statement: "Every API call answers within 200 ms",
      severity: "high",
      assertion: "p95 latency < 200 ms",
      failureIndicator: "p95 latency >= 200 ms",
      referenceUrl: "https://jira.example.com/browse/REQ-42",
    };
    const post = (body: Record<string, unknown>) =>
      app.request("/api/v1/invariants", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(body),
      });
    const issuePaths = async (res: Response) =>
      ((await res.json()) as { details: { path: (string | number)[] }[] }).details.map((d) =>
        d.path.join("."),
      );

    it("creates with all required fields: 201, server UUID, pending, creator from the session (INV-MGMT-001)", async () => {
      const res = await post(validBody);
      expect(res.status).toBe(201);
      const data = (await res.json()) as Record<string, unknown>;
      expect(data.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(data.status).toBe("pending");
      expect(data.createdBy).toEqual(expect.any(String));
      expect(data.createdBy).not.toBe("");
      expect(data.referenceUrl).toBe(validBody.referenceUrl);
    });

    it.each(["title", "statement", "severity", "assertion", "failureIndicator"])(
      "rejects a missing %s with 400 and names the field (INV-MGMT-001)",
      async (field) => {
        const body = Object.fromEntries(Object.entries(validBody).filter(([key]) => key !== field));
        const res = await post(body);
        expect(res.status).toBe(400);
        expect(await issuePaths(res)).toContain(field);
      },
    );

    it("ignores a client-provided id and uses a server UUID (INV-MGMT-001)", async () => {
      const res = await post({ ...validBody, id: "client-chosen-id" });
      expect(res.status).toBe(201);
      const data = (await res.json()) as { id: string };
      expect(data.id).not.toBe("client-chosen-id");
      const getRes = await app.request("/api/v1/invariants/client-chosen-id", {
        headers: authHeaders(),
      });
      expect(getRes.status).toBe(404);
    });

    it("ignores a client-provided status: a new invariant is pending (INV-MGMT-002)", async () => {
      const res = await post({ ...validBody, status: "active" });
      expect(res.status).toBe(201);
      expect(((await res.json()) as { status: string }).status).toBe("pending");
    });

    it("rejects a missing referenceUrl with 400 and names the field (INV-MGMT-007)", async () => {
      const { referenceUrl: _omit, ...body } = validBody;
      void _omit;
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await issuePaths(res)).toContain("referenceUrl");
    });

    it('rejects referenceUrl "not-a-url" with 400 at create and at update (INV-MGMT-007)', async () => {
      const res = await post({ ...validBody, referenceUrl: "not-a-url" });
      expect(res.status).toBe(400);
      expect(await issuePaths(res)).toContain("referenceUrl");

      const inv = await createInvariant();
      const patch = await app.request(`/api/v1/invariants/${inv.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ referenceUrl: "not-a-url" }),
      });
      expect(patch.status).toBe(400);
      expect(await issuePaths(patch)).toContain("referenceUrl");
    });

    it("accepts an unreachable but well-formed referenceUrl (INV-MGMT-007: no reachability check)", async () => {
      const res = await post({ ...validBody, referenceUrl: "https://does-not-exist.invalid/req" });
      expect(res.status).toBe(201);
    });
  });

  describe("INV: State Machine", () => {
    it("new invariants start in status 'pending'", async () => {
      const inv = await createInvariant();
      expect(inv.status).toBe("pending");
    });

    it("allows valid transitions: pending → active → inactive → active → archived", async () => {
      const inv = await createInvariant();

      let res = await transitionTo(inv.id, "active");
      expect(res.status).toBe(200);

      res = await transitionTo(inv.id, "inactive");
      expect(res.status).toBe(200);

      res = await transitionTo(inv.id, "active");
      expect(res.status).toBe(200);

      res = await transitionTo(inv.id, "archived");
      expect(res.status).toBe(200);
    });

    // All 16 source/target pairs (incl. rejected ones): invariant-status-matrix.test.ts (INV-TEST-009)

    it("returns fully populated invariant (including labels and createdByDisplay) on status transition (F-API-083)", async () => {
      const inv = await createInvariant({ labels: { transition: "test" } });

      const res = await transitionTo(inv.id, "active");
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        status: string;
        labels: Record<string, string>;
        createdByDisplay: string;
      };
      expect(data.status).toBe("active");
      expect(data.labels).toEqual({ transition: "test" });
      expect(data.createdByDisplay).toBe(ADMIN_EMAIL);
    });
  });

  describe("INV: Immutable Fields (INV-MGMT-004)", () => {
    it("cannot change id, createdAt, createdBy via PATCH", async () => {
      const inv = await createInvariant();

      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({
          id: "INV-MGMT-999",
          createdAt: "2000-01-01T00:00:00.000Z",
          createdBy: "hacker",
          source: "ai",
        }),
      });

      // Should succeed (204 or 200) but ignore immutable fields
      expect(res.status).toBeLessThan(400);

      const getRes = await app.request(`/api/v1/invariants/${inv.id}`, {
        headers: authHeaders(),
      });
      const data = (await getRes.json()) as {
        id: string;
        createdBy: string;
        createdAt: string;
        source: string;
      };
      expect(data.id).toBe(inv.id); // not changed
      expect(data.createdBy).not.toBe("hacker");
      expect(data.createdAt).toBe((inv as unknown as { createdAt: string }).createdAt);
      expect(data.source).toBe((inv as unknown as { source: string }).source);
      expect(data.source).not.toBe("ai");
    });

    it("cannot update status via field PATCH (only via /status endpoint)", async () => {
      const inv = await createInvariant();

      // status in the body is rejected (400) and nothing else is applied either.
      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ title: "Renamed by PATCH", status: "active" }),
      });
      expect(res.status).toBe(400);

      const getRes = await app.request(`/api/v1/invariants/${inv.id}`, {
        headers: authHeaders(),
      });
      const data = (await getRes.json()) as { status: string; title: string };
      expect(data.title).toBe("Test Invariant");
      expect(data.status).toBe("pending"); // unchanged
    });

    it("cannot update archived invariants (INV-MGMT-004)", async () => {
      const inv = await createInvariant();
      await transitionTo(inv.id, "archived");

      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ title: "Changed" }),
      });
      expect(res.status).toBe(409);
    });
  });

  describe("INV: No Delete (INV-MGMT-005)", () => {
    it("DELETE on invariants returns 405", async () => {
      const inv = await createInvariant();

      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      expect(res.status).toBe(405);
    });
  });

  describe("PROT: Append-Only Protocol", () => {
    it("creates protocol entries successfully", async () => {
      const inv = await createInvariant();
      await transitionTo(inv.id, "active");

      const res = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          invariantId: inv.id,
          result: "passed",
          agent: "test-agent",
        }),
      });
      expect(res.status).toBe(201);
    });

    it("rejects DELETE on protocol entries", async () => {
      const inv = await createInvariant();
      await transitionTo(inv.id, "active");

      const createRes = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          invariantId: inv.id,
          result: "passed",
          agent: "test-agent",
        }),
      });
      const entry = (await createRes.json()) as { id: string };

      const delRes = await app.request(`/api/v1/protocol/${entry.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      expect(delRes.status).toBe(405);
    });

    it("rejects PUT/PATCH on protocol entries", async () => {
      const inv = await createInvariant();
      await transitionTo(inv.id, "active");

      const createRes = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          invariantId: inv.id,
          result: "passed",
          agent: "test-agent",
        }),
      });
      const entry = (await createRes.json()) as { id: string };

      const patchRes = await app.request(`/api/v1/protocol/${entry.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ result: "failed" }),
      });
      expect(patchRes.status).toBe(405);
    });

    it("requires notes when result is 'failed'", async () => {
      const inv = await createInvariant();
      await transitionTo(inv.id, "active");

      const res = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          invariantId: inv.id,
          result: "failed",
          agent: "test-agent",
          // no notes → should fail
        }),
      });
      expect(res.status).toBe(400);
    });

    it("requires notes when result is 'not-testable'", async () => {
      const inv = await createInvariant();
      await transitionTo(inv.id, "active");

      const res = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          invariantId: inv.id,
          result: "not-testable",
          agent: "test-agent",
          // no notes → should fail
        }),
      });
      expect(res.status).toBe(400);
    });

    it("rejects protocol entry for non-existent invariant (INV-PROT-001)", async () => {
      const res = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          invariantId: "non-existent-id",
          result: "passed",
          agent: "test-agent",
        }),
      });
      expect(res.status).toBe(404);
    });

    it("rejects invalid testedAfter date format (F-API-085)", async () => {
      const res = await app.request("/api/v1/protocol?testedAfter=invalid-date", {
        method: "GET",
        headers: authHeaders(),
      });
      expect(res.status).toBe(400);
    });
  });

  describe("PROT: Denormalization", () => {
    it("updates lastResult and lastTestedAt on invariant", async () => {
      const inv = await createInvariant();
      await transitionTo(inv.id, "active");

      await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          invariantId: inv.id,
          result: "passed",
          agent: "test-agent",
        }),
      });

      const getRes = await app.request(`/api/v1/invariants/${inv.id}`, {
        headers: authHeaders(),
      });
      const data = (await getRes.json()) as {
        lastResult: string;
        lastTestedAt: string;
        lastSuccessAt: string;
      };
      expect(data.lastResult).toBe("passed");
      expect(data.lastTestedAt).toBeDefined();
      expect(data.lastSuccessAt).toBeDefined();
    });

    it("sets lastSuccessAt only for 'passed' results", async () => {
      const inv = await createInvariant();
      await transitionTo(inv.id, "active");

      await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          invariantId: inv.id,
          result: "failed",
          agent: "test-agent",
          notes: "Something went wrong",
        }),
      });

      const getRes = await app.request(`/api/v1/invariants/${inv.id}`, {
        headers: authHeaders(),
      });
      const data = (await getRes.json()) as {
        lastResult: string;
        lastSuccessAt: string | null;
      };
      expect(data.lastResult).toBe("failed");
      expect(data.lastSuccessAt).toBeNull();
    });
  });

  describe("HITL: System tokens cannot transition status", () => {
    it("system token can create but not transition", async () => {
      const tokenRes = await app.request("/api/v1/admin/tokens", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ name: "hitl-test-token" }),
      });
      const { token } = (await tokenRes.json()) as { token: string };

      // Create works
      const createRes = await app.request("/api/v1/invariants", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: "HITL Test",
          statement: "Test HITL",
          severity: "high",
          assertion: "A",
          failureIndicator: "B",
          referenceUrl: "https://example.com/test",
        }),
      });
      expect(createRes.status).toBe(201);
      const inv = (await createRes.json()) as { id: string };

      // Transition blocked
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

  describe("INV: List Filters & Edge Cases", () => {
    it("filters by status", async () => {
      const res = await app.request("/api/v1/invariants?status=pending", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { data: Array<{ status: string }> };
      for (const item of data.data) {
        expect(item.status).toBe("pending");
      }
    });

    it("filters by severity", async () => {
      const res = await app.request("/api/v1/invariants?severity=medium", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
    });

    it("filters by lastResult", async () => {
      const res = await app.request("/api/v1/invariants?lastResult=passed", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
    });

    it("filters by notTestedSinceDays", async () => {
      const res = await app.request("/api/v1/invariants?notTestedSinceDays=1", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
    });

    it("searches with q (fulltext)", async () => {
      const res = await app.request("/api/v1/invariants?q=Test", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
    });

    it("respects limit and offset", async () => {
      const res = await app.request("/api/v1/invariants?limit=2&offset=0", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        data: unknown[];
        meta: { limit: number; offset: number };
      };
      expect(data.meta.limit).toBe(2);
      expect(data.meta.offset).toBe(0);
      expect(data.data.length).toBeLessThanOrEqual(2);
    });

    it("defaults to limit=50 when not specified", async () => {
      const res = await app.request("/api/v1/invariants", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        data: unknown[];
        meta: { limit: number; offset: number };
      };
      expect(data.meta.limit).toBe(50);
      expect(data.meta.offset).toBe(0);
    });

    it("returns 404 for non-existent invariant", async () => {
      const res = await app.request("/api/v1/invariants/00000000-0000-0000-0000-000000000000", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(404);
    });

    it("rejects invalid update schema", async () => {
      const inv = await createInvariant();
      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ severity: "invalid-value" }),
      });
      expect(res.status).toBe(400);
    });

    it("rejects transition on non-existent invariant", async () => {
      const res = await app.request("/api/v1/invariants/INV-MGMT-999/status", {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ status: "active" }),
      });
      expect(res.status).toBe(404);
    });

    it("rejects invalid transition schema", async () => {
      const inv = await createInvariant();
      const res = await app.request(`/api/v1/invariants/${inv.id}/status`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ status: "nonexistent" }),
      });
      expect(res.status).toBe(400);
    });
  });

  describe("INV: Labels", () => {
    it("creates invariant with labels", async () => {
      const res = await app.request("/api/v1/invariants", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          title: "Labels Test",
          statement: "System must handle labels",
          severity: "medium",
          assertion: "Labels are stored",
          failureIndicator: "Labels missing",
          referenceUrl: "https://example.com/test",
          labels: { aspect: "i18n", team: "frontend" },
        }),
      });
      expect(res.status).toBe(201);
      const data = (await res.json()) as { labels: Record<string, string> };
      expect(data.labels).toEqual({ aspect: "i18n", team: "frontend" });
    });

    it("GET single invariant includes labels", async () => {
      const inv = await createInvariant({ labels: { aspect: "a11y" } });

      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { labels: Record<string, string> };
      expect(data.labels).toEqual({ aspect: "a11y" });
    });

    it("GET single invariant returns empty labels object when none set", async () => {
      const inv = await createInvariant();

      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        headers: authHeaders(),
      });
      const data = (await res.json()) as { labels: Record<string, string> };
      expect(data.labels).toEqual({});
    });

    it("list includes labels for each item", async () => {
      await createInvariant({ labels: { env: "staging" } });

      const res = await app.request("/api/v1/invariants?q=Test+Invariant", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { data: Array<{ labels: Record<string, string> }> };
      expect(data.data.length).toBeGreaterThan(0);
      // Every item should have a labels property (object)
      for (const item of data.data) {
        expect(typeof item.labels).toBe("object");
      }
    });

    it("filters by single label", async () => {
      const inv = await createInvariant({
        title: "Label Filter Test",
        labels: { aspect: "security" },
      });

      const res = await app.request("/api/v1/invariants?labels.aspect=security", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        data: Array<{ id: string; labels: Record<string, string> }>;
      };
      expect(data.data.length).toBeGreaterThanOrEqual(1);
      const found = data.data.find((d) => d.id === inv.id);
      expect(found).toBeDefined();
      if (found) {
        expect(found.labels.aspect).toBe("security");
      }
    });

    it("filters by multiple labels (AND)", async () => {
      await createInvariant({
        title: "Multi Label A",
        labels: { aspect: "perf", team: "backend" },
      });
      await createInvariant({
        title: "Multi Label B",
        labels: { aspect: "perf", team: "frontend" },
      });

      const res = await app.request("/api/v1/invariants?labels.aspect=perf&labels.team=backend", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { data: Array<{ title: string }> };
      expect(data.data.length).toBeGreaterThanOrEqual(1);
      for (const item of data.data) {
        expect(item.title).not.toBe("Multi Label B");
      }
    });

    it("returns empty list for non-matching label filter", async () => {
      const res = await app.request("/api/v1/invariants?labels.nonexistent=xyz", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { data: unknown[] };
      expect(data.data).toEqual([]);
    });

    it("updates labels (replaces all)", async () => {
      const inv = await createInvariant({ labels: { old: "value" } });

      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ labels: { new: "replaced" } }),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { labels: Record<string, string> };
      expect(data.labels).toEqual({ new: "replaced" });
    });

    it("removes all labels when set to empty object", async () => {
      const inv = await createInvariant({ labels: { remove: "me" } });

      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ labels: {} }),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { labels: Record<string, string> };
      expect(data.labels).toEqual({});
    });

    it("PATCH without labels does not remove existing labels", async () => {
      const inv = await createInvariant({ labels: { keep: "me" } });

      const res = await app.request(`/api/v1/invariants/${inv.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ title: "Updated Title" }),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { labels: Record<string, string> };
      expect(data.labels).toEqual({ keep: "me" });
    });
  });

  describe("INV: Additional Branch Coverage Edge Cases", () => {
    it("returns 404 when patching a non-existent invariant", async () => {
      const res = await app.request("/api/v1/invariants/00000000-0000-0000-0000-000000000000", {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ title: "New Title" }),
      });
      expect(res.status).toBe(404);
    });

    it("rejects invalid query parameters on GET invariants (400)", async () => {
      const res = await app.request("/api/v1/invariants?notTestedSinceDays=abc", {
        headers: authHeaders(),
      });
      expect(res.status).toBe(400);
    });
  });

  // PR-136 (F-API-188, F-API-190): server-set fields on create, required fields on update.
  describe("Server-set fields on create (INV-MGMT-008, INV-PROT-008)", () => {
    const FORGED = { createdBy: "forged-user", createdAt: "2000-01-01T00:00:00.000Z" };

    it("INV-MGMT-008: createdAt, createdBy and source in the body do not change the stored values", async () => {
      const before = Date.now();
      const { id } = await createInvariant({ ...FORGED, source: "ai" });
      const res = await app.request(`/api/v1/invariants/${id}`, { headers: authHeaders() });
      const inv = (await res.json()) as { createdBy: string; createdAt: string; source: string };
      expect(inv.createdBy).not.toBe(FORGED.createdBy);
      expect(Date.parse(inv.createdAt)).toBeGreaterThanOrEqual(before - 1000);
      expect(inv.source).toBe("human");
    });

    it("INV-PROT-008: createdAt, createdBy, testedAt and source in the body do not change the stored values", async () => {
      const { id: invariantId } = await createInvariant();
      const before = Date.now();
      const res = await app.request("/api/v1/protocol", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          invariantId,
          result: "passed",
          ...FORGED,
          testedAt: "2000-01-01T00:00:00.000Z",
          source: "ai",
        }),
      });
      expect(res.status).toBe(201);
      const entry = (await res.json()) as {
        createdBy: string;
        createdAt: string;
        testedAt: string;
        source: string;
      };
      expect(entry.createdBy).not.toBe(FORGED.createdBy);
      expect(Date.parse(entry.createdAt)).toBeGreaterThanOrEqual(before - 1000);
      expect(Date.parse(entry.testedAt)).toBeGreaterThanOrEqual(before - 1000);
      expect(entry.source).toBe("human");
    });
  });

  describe("Required fields on update (INV-MGMT-009)", () => {
    for (const field of ["title", "statement", "assertion", "failureIndicator", "referenceUrl"]) {
      it(`INV-MGMT-009: PATCH with an empty ${field} is 400 and leaves the invariant unchanged`, async () => {
        const { id } = await createInvariant();
        const before = await (
          await app.request(`/api/v1/invariants/${id}`, { headers: authHeaders() })
        ).json();
        const res = await app.request(`/api/v1/invariants/${id}`, {
          method: "PATCH",
          headers: authHeaders(),
          body: JSON.stringify({ [field]: "" }),
        });
        expect(res.status).toBe(400);
        const after = await (
          await app.request(`/api/v1/invariants/${id}`, { headers: authHeaders() })
        ).json();
        expect(after).toEqual(before);
      });
    }
  });
});

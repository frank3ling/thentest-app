import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../db.js";
import { users, invariants } from "../schema.js";
import { eq } from "drizzle-orm";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";

/**
 * Invariant List Sorting Tests (REQ-UI-067)
 *
 * Verifies tab-specific sort order:
 * - Review: createdAt DESC
 * - Active: lastTestedAt DESC
 * - Inactive: updatedAt DESC
 * - Archived: updatedAt DESC
 */

const ADMIN_EMAIL = "sort-test-admin@test.local";
const PASSWORD = "SortTestPassword123!";
let adminCookie: string;

async function setupAdmin() {
  const hash = await argon2.hash(PASSWORD);
  db.insert(users)
    .values({
      id: randomBytes(16).toString("hex"),
      email: ADMIN_EMAIL,
      passwordHash: hash,
      role: "admin",
      status: "active",
      failedLoginAttempts: 0,
      isInitialAdmin: true,
      createdAt: new Date().toISOString(),
    })
    .run();

  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: PASSWORD }),
  });
  const setCookie = res.headers.get("set-cookie") ?? "";
  const match = setCookie.match(/session=([^;]+)/);
  adminCookie = match?.[1] ?? "";
}

function authHeaders() {
  return {
    Cookie: `session=${adminCookie}`,
    "Content-Type": "application/json",
  };
}

async function createInvariant(overrides: Record<string, unknown> = {}) {
  const res = await app.request("/api/v1/invariants", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      title: "Sort Test Invariant",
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
  const res = await app.request(`/api/v1/invariants/${id}/status`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ status }),
  });
  expect(res.status).toBe(200);
  return res;
}

async function fetchList(status: string) {
  const res = await app.request(`/api/v1/invariants?status=${status}`, {
    headers: authHeaders(),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as Record<string, unknown>;
  return body.data as Array<{
    id: string;
    severity: string;
    createdAt: string;
    updatedAt: string;
    lastTestedAt: string | null;
  }>;
}

describe("Invariant List Sorting (REQ-UI-067)", () => {
  beforeAll(async () => {
    await setupAdmin();
  });

  describe("Review tab: createdAt DESC", () => {
    it("returns newest invariants first", async () => {
      const inv1 = await createInvariant({ title: "Sort-Review-Old" });
      // Small delay to ensure different timestamps
      await new Promise((r) => setTimeout(r, 20));
      const inv2 = await createInvariant({ title: "Sort-Review-New" });

      const list = await fetchList("pending");
      const ids = list.map((i) => i.id);
      const idx1 = ids.indexOf(inv1.id);
      const idx2 = ids.indexOf(inv2.id);

      expect(idx2).toBeLessThan(idx1); // newer one first
    });
  });

  describe("Active tab: lastTestedAt DESC", () => {
    it("sorts by lastTestedAt descending (most recently tested first)", async () => {
      const invA = await createInvariant({ title: "Sort-Active-TestedOld", severity: "high" });
      const invB = await createInvariant({ title: "Sort-Active-TestedNew", severity: "low" });

      await transitionTo(invA.id, "active");
      await transitionTo(invB.id, "active");

      // Manually set lastTestedAt to control order
      const now = new Date();
      const older = new Date(now.getTime() - 60000).toISOString();
      const newer = now.toISOString();

      db.update(invariants).set({ lastTestedAt: older }).where(eq(invariants.id, invA.id)).run();
      db.update(invariants).set({ lastTestedAt: newer }).where(eq(invariants.id, invB.id)).run();

      const list = await fetchList("active");
      const ids = list.map((i) => i.id);
      const idxA = ids.indexOf(invA.id);
      const idxB = ids.indexOf(invB.id);

      expect(idxB).toBeLessThan(idxA); // newer tested first
    });
  });

  describe("Inactive tab: updatedAt DESC", () => {
    it("returns most recently deactivated first", async () => {
      const inv1 = await createInvariant({ title: "Sort-Inactive-First" });
      const inv2 = await createInvariant({ title: "Sort-Inactive-Second" });

      await transitionTo(inv1.id, "active");
      await transitionTo(inv1.id, "inactive");
      await new Promise((r) => setTimeout(r, 20));
      await transitionTo(inv2.id, "active");
      await transitionTo(inv2.id, "inactive");

      const list = await fetchList("inactive");
      const ids = list.map((i) => i.id);
      const idx1 = ids.indexOf(inv1.id);
      const idx2 = ids.indexOf(inv2.id);

      expect(idx2).toBeLessThan(idx1); // more recently deactivated first
    });
  });

  describe("Archived tab: updatedAt DESC", () => {
    it("returns most recently archived first", async () => {
      const inv1 = await createInvariant({ title: "Sort-Archived-First" });
      const inv2 = await createInvariant({ title: "Sort-Archived-Second" });

      await transitionTo(inv1.id, "active");
      await transitionTo(inv1.id, "archived");
      await new Promise((r) => setTimeout(r, 20));
      await transitionTo(inv2.id, "active");
      await transitionTo(inv2.id, "archived");

      const list = await fetchList("archived");
      const ids = list.map((i) => i.id);
      const idx1 = ids.indexOf(inv1.id);
      const idx2 = ids.indexOf(inv2.id);

      expect(idx2).toBeLessThan(idx1); // more recently archived first
    });
  });
});

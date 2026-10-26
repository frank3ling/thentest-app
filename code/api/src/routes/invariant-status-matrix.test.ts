import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";

/**
 * Status transition matrix (INV-MGMT-003, INV-TEST-009)
 *
 * Checks all 16 pairs of source and target status against the transition table in
 * spec/invariant-management.md (Requirement "Status Transition"): 7 allowed transitions
 * (200, status changes), 4 transitions to the current status (idempotent no-op, 200,
 * nothing written — F-API-059) and 5 rejected ones (409). The expected matrix is copied
 * from the spec on purpose — importing VALID_TRANSITIONS from the service would test the
 * code against itself.
 */

type Status = "pending" | "active" | "inactive" | "archived";

const STATUSES: Status[] = ["pending", "active", "inactive", "archived"];

// Transition table from spec/invariant-management.md — keep in sync with the spec, not the code.
const ALLOWED: Record<Status, Status[]> = {
  pending: ["active", "archived"],
  active: ["inactive", "archived"],
  inactive: ["active", "archived"],
  archived: ["pending"],
};

// Allowed steps from a freshly created (pending) invariant to each source status.
const PATH_TO: Record<Status, Status[]> = {
  pending: [],
  active: ["active"],
  inactive: ["active", "inactive"],
  archived: ["archived"],
};

const ADMIN_EMAIL = "matrix-test-admin@test.local";
const PASSWORD = "MatrixTestPassword123!";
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
    isInitialAdmin: false,
    createdAt: new Date().toISOString(),
  });

  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: PASSWORD }),
  });
  const setCookie = res.headers.get("set-cookie") ?? "";
  adminCookie = setCookie.match(/session=([^;]+)/)?.[1] ?? "";
}

function authHeaders() {
  return { Cookie: `session=${adminCookie}`, "Content-Type": "application/json" };
}

async function transitionTo(id: string, status: Status) {
  return app.request(`/api/v1/invariants/${id}/status`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ status }),
  });
}

async function fetchInvariant(id: string): Promise<{ status: string; updatedAt: string }> {
  const res = await app.request(`/api/v1/invariants/${id}`, { headers: authHeaders() });
  expect(res.status).toBe(200);
  return (await res.json()) as { status: string; updatedAt: string };
}

async function currentStatus(id: string): Promise<string> {
  return (await fetchInvariant(id)).status;
}

async function createInvariantIn(status: Status): Promise<string> {
  const res = await app.request("/api/v1/invariants", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      title: `Matrix invariant (${status})`,
      statement: "System must do X",
      severity: "medium",
      assertion: "X is true",
      failureIndicator: "X is false",
      referenceUrl: "https://example.com/matrix",
    }),
  });
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  for (const step of PATH_TO[status]) {
    expect((await transitionTo(id, step)).status).toBe(200);
  }
  expect(await currentStatus(id)).toBe(status);
  return id;
}

const PAIRS = STATUSES.flatMap((from) =>
  STATUSES.map((to) => ({
    from,
    to,
    kind: from === to ? "no-op" : ALLOWED[from].includes(to) ? "allowed" : "rejected",
  })),
);

describe("INV-MGMT-003 / INV-TEST-009: status transition matrix", () => {
  beforeAll(async () => {
    await setupAdmin();
  });

  it("covers all 16 source/target pairs", () => {
    expect(PAIRS).toHaveLength(16);
    expect(PAIRS.filter((p) => p.kind === "allowed")).toHaveLength(7);
    expect(PAIRS.filter((p) => p.kind === "no-op")).toHaveLength(4);
    expect(PAIRS.filter((p) => p.kind === "rejected")).toHaveLength(5);
  });

  it.each(PAIRS.filter((p) => p.kind === "allowed"))(
    "$from → $to is allowed (200)",
    async ({ from, to }) => {
      const id = await createInvariantIn(from);
      const res = await transitionTo(id, to);
      expect(res.status).toBe(200);
      expect(await currentStatus(id)).toBe(to);
    },
  );

  it.each(PAIRS.filter((p) => p.kind === "no-op"))(
    "$from → $to is an idempotent no-op (200, nothing written)",
    async ({ from, to }) => {
      const id = await createInvariantIn(from);
      const before = await fetchInvariant(id);
      const res = await transitionTo(id, to);
      expect(res.status).toBe(200);
      expect(await fetchInvariant(id)).toEqual(before);
    },
  );

  it.each(PAIRS.filter((p) => p.kind === "rejected"))(
    "$from → $to is rejected (409), status unchanged",
    async ({ from, to }) => {
      const id = await createInvariantIn(from);
      const res = await transitionTo(id, to);
      expect(res.status).toBe(409);
      // Message required by the spec scenario "Invalid transition archived → active" (F-API-160).
      expect(await res.json()).toMatchObject({ error: `Invalid transition: ${from} → ${to}` });
      expect(await currentStatus(id)).toBe(from);
    },
  );
});

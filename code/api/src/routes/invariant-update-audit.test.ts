import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { randomBytes } from "crypto";
import * as argon2 from "argon2";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import { events } from "../events.js";
import { invariantRepository } from "../repositories/invariant.repository.js";

/**
 * F-API-160 — change detection on field updates (what counts as a change for the audit
 * event), the guard against concurrent status changes (F-API-109) and empty labels on
 * create. Found as surviving mutants in the first mutation run (PR-116). The 409 message
 * text for rejected transitions is asserted in invariant-status-matrix.test.ts.
 */

const PASSWORD = "UpdateAuditPass123!";
let cookie = "";
const updated: Array<{ id?: string; fieldsChanged?: string[] }> = [];
const statusChanged: Array<{ id?: string }> = [];

function headers() {
  return { Cookie: `session=${cookie}`, "Content-Type": "application/json" };
}

async function createInvariant(extra: Record<string, unknown> = {}) {
  const res = await app.request("/api/v1/invariants", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      title: "audit title",
      statement: "audit statement",
      severity: "medium",
      assertion: "a",
      failureIndicator: "f",
      referenceUrl: "https://example.com/audit",
      ...extra,
    }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; labels: Record<string, string> };
}

async function patch(id: string, body: Record<string, unknown>) {
  const res = await app.request(`/api/v1/invariants/${id}`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  return updated.filter((e) => e.id === id).map((e) => e.fieldsChanged);
}

beforeAll(async () => {
  events.on("invariant:updated", (data: { record?: { id?: string; fieldsChanged?: string[] } }) => {
    updated.push(data.record ?? {});
  });
  events.on("invariant:status-changed", (data: { record?: { id?: string } }) => {
    statusChanged.push(data.record ?? {});
  });

  const email = "update-audit-admin@test.local";
  await db.insert(users).values({
    id: randomBytes(16).toString("hex"),
    email,
    passwordHash: await argon2.hash(PASSWORD),
    role: "admin",
    status: "active",
    failedLoginAttempts: 0,
    isInitialAdmin: false,
    createdAt: new Date().toISOString(),
  });
  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  cookie = (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
});

beforeEach(() => {
  updated.length = 0;
  statusChanged.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("F-API-160: change detection on PATCH /invariants/:id", () => {
  it("lists exactly the fields whose value changed", async () => {
    const { id } = await createInvariant();
    expect(await patch(id, { title: "audit title", statement: "new statement" })).toEqual([
      ["statement"],
    ]);
  });

  it("emits no audit event when nothing changed", async () => {
    const { id } = await createInvariant();
    expect(await patch(id, { title: "audit title", severity: "medium" })).toEqual([]);
  });

  it("treats the same labels in a different order as unchanged", async () => {
    // Stored in non-alphabetical order so the comparison cannot rely on the DB sorting rows.
    const { id } = await createInvariant({ labels: { team: "core", area: "auth" } });
    expect(await patch(id, { labels: { area: "auth", team: "core" } })).toEqual([]);
  });

  it("records labels added to an invariant that had none", async () => {
    const { id } = await createInvariant();
    expect(await patch(id, { labels: { area: "auth" } })).toEqual([["labels"]]);
  });
});

describe("F-API-160: concurrent status change (F-API-109, INV-MGMT-003)", () => {
  it("rejects the transition with 409 and emits nothing when the row changed underneath", async () => {
    const { id } = await createInvariant();
    // The conditional UPDATE affects 0 rows when another request changed the status
    // between read and write.
    vi.spyOn(invariantRepository, "updateStatus").mockResolvedValueOnce(0);

    const res = await app.request(`/api/v1/invariants/${id}/status`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status: "active" }),
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      error: "Invalid transition: status changed concurrently",
    });
    expect(statusChanged.filter((e) => e.id === id)).toEqual([]);
  });
});

describe("F-API-160: empty labels on create", () => {
  it("accepts an empty label object", async () => {
    const created = await createInvariant({ labels: {} });
    expect(created.labels).toEqual({});
  });
});

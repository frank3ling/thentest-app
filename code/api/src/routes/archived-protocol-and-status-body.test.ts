import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import { hashPassword } from "../services/auth.utils.js";
import { randomUUID } from "crypto";

/**
 * PR-137:
 * - INV-MGMT-010: PATCH /invariants/:id/status accepts only `status`; any other field is 400.
 * - INV-PROT-009: a result for an archived invariant is 409, no entry, invariant unchanged.
 * - The denormalization of a new result leaves `updatedAt` untouched.
 */

const EMAIL = `pr137-${randomUUID()}@test.local`;
const PASSWORD = "Pr137TestPassword123!";
let cookie: string;

function headers() {
  return { Cookie: `session=${cookie}`, "Content-Type": "application/json" };
}

async function createInvariant(title: string): Promise<string> {
  const res = await app.request("/api/v1/invariants", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      title,
      statement: "s",
      severity: "low",
      assertion: "a",
      failureIndicator: "f",
      referenceUrl: "https://example.com/pr137",
    }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function getInvariant(id: string) {
  const res = await app.request(`/api/v1/invariants/${id}`, { headers: headers() });
  return (await res.json()) as {
    status: string;
    updatedAt: string;
    lastResult: string | null;
    lastTestedAt: string | null;
  };
}

function transition(id: string, body: Record<string, unknown>) {
  return app.request(`/api/v1/invariants/${id}/status`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify(body),
  });
}

function report(invariantId: string, result = "passed") {
  return app.request("/api/v1/protocol", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ invariantId, result, notes: "n" }),
  });
}

beforeAll(async () => {
  await db.insert(users).values({
    id: randomUUID(),
    email: EMAIL,
    passwordHash: await hashPassword(PASSWORD),
    role: "admin",
    status: "active",
    failedLoginAttempts: 0,
    isInitialAdmin: false,
    createdAt: new Date().toISOString(),
  });
  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  cookie = (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
});

describe("PATCH /invariants/:id/status accepts only status (INV-MGMT-010)", () => {
  it.each([{ comment: "ready" }, { title: "sneaky" }])(
    "rejects %j next to status with 400 and leaves the status unchanged",
    async (extra) => {
      const id = await createInvariant("status body");
      const res = await transition(id, { status: "active", ...extra });
      expect(res.status).toBe(400);
      expect((await getInvariant(id)).status).toBe("pending");
    },
  );

  it("accepts a body with only status", async () => {
    const id = await createInvariant("status only");
    expect((await transition(id, { status: "active" })).status).toBe(200);
  });
});

describe("POST /protocol for an archived invariant (INV-PROT-009)", () => {
  it("is 409, creates no entry and leaves the invariant unchanged", async () => {
    const id = await createInvariant("archived target");
    expect((await transition(id, { status: "archived" })).status).toBe(200);
    const before = await getInvariant(id);

    const res = await report(id, "failed");
    expect(res.status).toBe(409);

    const list = await app.request(`/api/v1/protocol?invariantId=${id}`, { headers: headers() });
    expect(((await list.json()) as { meta: { total: number } }).meta.total).toBe(0);
    expect(await getInvariant(id)).toEqual(before);
  });

  it("still accepts a result for a pending invariant", async () => {
    const id = await createInvariant("pending target");
    expect((await report(id)).status).toBe(201);
  });
});

describe("a new result does not touch updatedAt (PR-137)", () => {
  it("sets lastResult and lastTestedAt, keeps updatedAt", async () => {
    const id = await createInvariant("updatedAt target");
    const before = await getInvariant(id);
    await new Promise((r) => setTimeout(r, 5));

    expect((await report(id)).status).toBe(201);
    const after = await getInvariant(id);
    expect(after.lastResult).toBe("passed");
    expect(after.lastTestedAt).not.toBeNull();
    expect(after.updatedAt).toBe(before.updatedAt);
  });
});

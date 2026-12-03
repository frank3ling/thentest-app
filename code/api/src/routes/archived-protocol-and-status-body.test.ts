import { describe, it, expect, beforeAll, vi } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import { hashPassword } from "../services/auth.utils.js";
import { randomUUID } from "crypto";
import { invariantRepository } from "../repositories/invariant.repository.js";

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
  it.each([
    { comment: "ready" },
    { title: "sneaky" },
    { source: "ai" },
    { createdBy: "someone" },
    { id: "other-id" },
    { foo: 1 },
  ])("rejects %j next to status with 400 and leaves the status unchanged", async (extra) => {
    const id = await createInvariant("status body");
    const res = await transition(id, { status: "active", ...extra });
    expect(res.status).toBe(400);
    expect((await getInvariant(id)).status).toBe("pending");
  });

  it.each([{}, { status: 42 }, { status: "deleted" }, { status: null }])(
    "rejects the body %j with 400 and leaves the status unchanged",
    async (body) => {
      const id = await createInvariant("status invalid");
      expect((await transition(id, body)).status).toBe(400);
      expect((await getInvariant(id)).status).toBe("pending");
    },
  );

  it("rejects an empty request body with 400", async () => {
    const id = await createInvariant("status empty");
    const res = await app.request(`/api/v1/invariants/${id}/status`, {
      method: "PATCH",
      headers: headers(),
      body: "",
    });
    expect(res.status).toBe(400);
    expect((await getInvariant(id)).status).toBe("pending");
  });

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

  it.each([[[]], [["active"]], [["active", "inactive"]]] as const)(
    "still accepts a result after the transitions %j",
    async (steps) => {
      const id = await createInvariant("accepted target");
      for (const status of steps) {
        expect((await transition(id, { status })).status).toBe(200);
      }
      expect((await report(id)).status).toBe(201);
    },
  );

  it("is 409 without entry when the invariant is archived between read and write", async () => {
    const id = await createInvariant("race target");
    const stale = await invariantRepository.findById(id);
    expect((await transition(id, { status: "archived" })).status).toBe(200);
    const before = await getInvariant(id);

    // The read still sees the old status; the archive has already been committed.
    const spy = vi.spyOn(invariantRepository, "findById").mockResolvedValueOnce(stale);
    try {
      const res = await report(id, "failed");
      expect(res.status).toBe(409);
    } finally {
      spy.mockRestore();
    }

    const list = await app.request(`/api/v1/protocol?invariantId=${id}`, { headers: headers() });
    expect(((await list.json()) as { meta: { total: number } }).meta.total).toBe(0);
    expect(await getInvariant(id)).toEqual(before);
  });
});

describe("a new result does not touch updatedAt (INV-PROT-003, PR-137)", () => {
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

import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";

/**
 * Backend Parity (INV-DB-002) — black-box parity test.
 *
 * Runs against whichever backend is active (libSQL by default, PostgreSQL when
 * DATABASE_URL is set). It only touches the HTTP API plus one portable admin
 * seed, so the SAME assertions must hold on both backends. This is the executable
 * proof of the behavioral-parity invariant in spec/persistence.md.
 */

const ADMIN_EMAIL = "parity-admin@test.local";
const PASSWORD = "ParityTestPassword123!";
let cookie: string;

const backend = process.env.DATABASE_URL ? "postgres" : "sqlite";

async function authHeaders(extra: Record<string, string> = {}) {
  return { Cookie: `session=${cookie}`, "Content-Type": "application/json", ...extra };
}

async function createInvariant(overrides: Record<string, unknown> = {}) {
  const res = await app.request("/api/v1/invariants", {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({
      title: "Parity Invariant",
      statement: "System must do X",
      severity: "high",
      assertion: "X is true",
      failureIndicator: "X is false",
      referenceUrl: "https://example.com/parity",
      ...overrides,
    }),
  });
  return res;
}

describe(`Backend Parity [${backend}]`, () => {
  beforeAll(async () => {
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
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    cookie = setCookie.match(/session=([^;]+)/)?.[1] ?? "";
    expect(cookie).not.toBe("");
  });

  it("creates an invariant: 201, UUID id, pending, referenceUrl echoed", async () => {
    const res = await createInvariant();
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, any>;
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.status).toBe("pending");
    expect(body.referenceUrl).toBe("https://example.com/parity");
  });

  it("round-trips labels through a transaction", async () => {
    const res = await createInvariant({ labels: { layer: "data", team: "qa" } });
    const inv = (await res.json()) as { id: string };

    const getRes = await app.request(`/api/v1/invariants/${inv.id}`, {
      headers: await authHeaders(),
    });
    expect(getRes.status).toBe(200);
    const got = (await getRes.json()) as { labels: Record<string, string> };
    expect(got.labels).toEqual({ layer: "data", team: "qa" });
  });

  it("enforces the state machine (pending → inactive is 409)", async () => {
    const inv = (await (await createInvariant()).json()) as { id: string };
    const res = await app.request(`/api/v1/invariants/${inv.id}/status`, {
      method: "PATCH",
      headers: await authHeaders(),
      body: JSON.stringify({ status: "inactive" }),
    });
    expect(res.status).toBe(409);
  });

  it("records a protocol entry, round-trips JSON attachments, and denormalizes (transaction)", async () => {
    const inv = (await (await createInvariant()).json()) as { id: string };

    const attachments = [{ url: "https://example.com/a.png", type: "image", name: "shot" }];
    const postRes = await app.request("/api/v1/protocol", {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        invariantId: inv.id,
        result: "passed",
        summary: "looks good",
        attachments,
        agent: "parity-agent",
      }),
    });
    expect(postRes.status).toBe(201);
    const entry = (await postRes.json()) as { id: string; attachments: unknown };
    expect(entry.attachments).toEqual(attachments);

    // Denormalization happens inside the same transaction as the insert.
    const getInv = await app.request(`/api/v1/invariants/${inv.id}`, {
      headers: await authHeaders(),
    });
    const invBody = (await getInv.json()) as { lastResult: string; lastTestedAt: string | null };
    expect(invBody.lastResult).toBe("passed");
    expect(invBody.lastTestedAt).not.toBeNull();
  });

  it("is append-only: DELETE on a protocol entry is 405", async () => {
    const inv = (await (await createInvariant()).json()) as { id: string };
    const postRes = await app.request("/api/v1/protocol", {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ invariantId: inv.id, result: "passed", agent: "parity-agent" }),
    });
    const entry = (await postRes.json()) as { id: string };

    const delRes = await app.request(`/api/v1/protocol/${entry.id}`, {
      method: "DELETE",
      headers: await authHeaders(),
    });
    expect(delRes.status).toBe(405);
  });

  it("filters invariants by a label (portable query path)", async () => {
    const marker = `m${randomBytes(4).toString("hex")}`;
    await createInvariant({ labels: { marker } });

    const res = await app.request(`/api/v1/invariants?labels.marker=${marker}`, {
      headers: await authHeaders(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Array<{ labels: Record<string, string> }> };
    expect(body.data.length).toBeGreaterThanOrEqual(1);
    expect(body.data.every((r) => r.labels.marker === marker)).toBe(true);
  });

  it("health reflects a reachable database (INV-DB-006)", async () => {
    const res = await app.request("/api/v1/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");
  });
});

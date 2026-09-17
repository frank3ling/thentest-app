import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

const ADMIN_EMAIL = "parity-admin@test.local";
const PASSWORD = "ParityTestPassword123!";
let cookie: string;

let container: StartedPostgreSqlContainer | null = null;
let app: any;
let db: any;
let users: any;
let backend = "sqlite";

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

describe("Backend Parity", () => {
  beforeAll(async () => {
    // Attempt to spin up Postgres via Testcontainers
    try {
      console.log("[parity-test] Starting PostgreSQL Testcontainer...");
      container = await new PostgreSqlContainer("postgres:16-alpine")
        .withDatabase("thentest")
        .withUsername("thentest")
        .withPassword("thentest")
        .start();

      process.env.DATABASE_URL = container.getConnectionUri();
      backend = "postgres";
      console.log(`[parity-test] Testcontainer started at: ${process.env.DATABASE_URL}`);
    } catch (err: any) {
      // In CI the whole point of this suite is to exercise Postgres, so a missing
      // container must fail loudly rather than silently degrade to SQLite and go
      // green without ever checking parity (F-API-133). Set REQUIRE_PARITY_PG=true
      // in the CI parity job.
      if (process.env.REQUIRE_PARITY_PG === "true") {
        throw new Error(
          `[parity-test] PostgreSQL Testcontainer required but unavailable: ${err.message}`,
        );
      }
      console.warn(
        `[parity-test] Could not start PostgreSQL Testcontainer (${err.message}). ` +
          `Falling back to SQLite — PARITY NOT VERIFIED (set REQUIRE_PARITY_PG=true to enforce).`,
      );
      backend = "sqlite";
    }

    // Dynamically import modules so they receive the updated process.env.DATABASE_URL
    const dbModule = await import("./db.js");
    db = dbModule.db;

    if (backend === "postgres") {
      const { runMigrations } = await import("./db.js");
      await runMigrations();
    }

    const tablesModule = await import("./tables.js");
    users = tablesModule.users;

    const indexModule = await import("../index.js");
    app = indexModule.app;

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
  }, 60000);

  afterAll(async () => {
    if (container) {
      console.log("[parity-test] Stopping PostgreSQL Testcontainer...");
      await container.stop();
    }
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

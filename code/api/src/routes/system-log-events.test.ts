import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { randomBytes, randomUUID, createHash } from "crypto";
import * as argon2 from "argon2";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users, passwordResets } from "../persistence/tables.js";
import { events } from "../events.js";
import { authService } from "../services/auth.service.js";

/**
 * F-API-159 — the events behind the system log ("Transitions are logged in system logs",
 * invariant-management.md) are emitted with the right name and payload. The log view itself
 * is Pro (system-log.ee.md); emitting the events is Free infrastructure and is tested here.
 * Found as surviving mutants in the first mutation run (PR-116).
 */

type Captured = { auth?: Record<string, unknown>; record?: Record<string, unknown>; tx?: unknown };
const captured = new Map<string, Captured[]>();
const EVENTS = [
  "invariant:created",
  "invariant:status-changed",
  "user:password-changed",
  "user:password-reset-redeemed",
];

const PASSWORD = "EventsPassword123!";
let adminId = "";
let adminEmail = "";
let cookie = "";

function headers() {
  return { Cookie: `session=${cookie}`, "Content-Type": "application/json" };
}

function emitted(event: string) {
  return captured.get(event) ?? [];
}

async function createInvariant(title: string) {
  const res = await app.request("/api/v1/invariants", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      title,
      statement: "events statement",
      severity: "medium",
      assertion: "a",
      failureIndicator: "f",
      referenceUrl: "https://example.com/events",
    }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function transition(id: string, body: Record<string, unknown>) {
  return app.request(`/api/v1/invariants/${id}/status`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  for (const event of EVENTS) {
    events.on(event, (data: Captured) => {
      captured.set(event, [...emitted(event), data]);
    });
  }

  adminId = randomBytes(16).toString("hex");
  adminEmail = "events-admin@test.local";
  await db.insert(users).values({
    id: adminId,
    email: adminEmail,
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
    body: JSON.stringify({ email: adminEmail, password: PASSWORD }),
  });
  cookie = (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
});

beforeEach(() => {
  captured.clear();
});

describe("F-API-159: invariant events", () => {
  it("emits invariant:created with id, title and source inside the transaction", async () => {
    const id = await createInvariant("event created");
    const [event] = emitted("invariant:created");
    expect(event.record).toEqual({ id, title: "event created", source: "human" });
    expect(event.auth).toMatchObject({ userId: adminId, type: "session" });
    expect(event.tx).toBeDefined();
  });

  it("emits invariant:status-changed with old and new status and the comment", async () => {
    const id = await createInvariant("event transition");
    captured.clear();

    expect((await transition(id, { status: "active", comment: "ready" })).status).toBe(200);
    expect(emitted("invariant:status-changed").map((e) => e.record)).toEqual([
      {
        id,
        title: "event transition",
        oldStatus: "pending",
        newStatus: "active",
        comment: "ready",
      },
    ]);
  });

  it("records a missing comment as null", async () => {
    const id = await createInvariant("event no comment");
    captured.clear();

    await transition(id, { status: "archived" });
    expect(emitted("invariant:status-changed").at(-1)?.record?.comment).toBeNull();
  });

  it("emits nothing for a no-op transition to the current status (INV-MGMT-003)", async () => {
    const id = await createInvariant("event no-op");
    captured.clear();

    expect((await transition(id, { status: "pending" })).status).toBe(200);
    expect(emitted("invariant:status-changed")).toEqual([]);
  });
});

describe("F-API-159: password events", () => {
  it("emits user:password-changed with the acting session", async () => {
    const res = await app.request("/api/v1/auth/password", {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "EventsPassword456!" }),
    });
    expect(res.status).toBe(200);

    const [event] = emitted("user:password-changed");
    expect(event.record).toEqual({ id: adminId, email: adminEmail });
    expect(event.auth).toMatchObject({ userId: adminId, type: "session" });
  });

  it("emits no event when the service is called without an auth context", async () => {
    const id = randomBytes(16).toString("hex");
    await db.insert(users).values({
      id,
      email: `events-${id}@test.local`,
      passwordHash: await argon2.hash(PASSWORD),
      role: "admin",
      status: "active",
      failedLoginAttempts: 0,
      isInitialAdmin: false,
      createdAt: new Date().toISOString(),
    });

    await authService.changePassword(id, PASSWORD, "AnotherPassword789!");
    expect(emitted("user:password-changed")).toEqual([]);
  });

  it("emits user:password-reset-redeemed for the reset owner", async () => {
    const id = randomBytes(16).toString("hex");
    const email = `reset-${id}@test.local`;
    await db.insert(users).values({
      id,
      email,
      passwordHash: await argon2.hash(PASSWORD),
      role: "admin",
      status: "active",
      failedLoginAttempts: 0,
      isInitialAdmin: false,
      createdAt: new Date().toISOString(),
    });
    const token = randomBytes(24).toString("hex");
    await db.insert(passwordResets).values({
      id: randomUUID(),
      userId: id,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    });

    const res = await app.request(`/api/v1/auth/reset/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "ResetPassword123!" }),
    });
    expect(res.status).toBe(200);

    const [event] = emitted("user:password-reset-redeemed");
    expect(event.record).toEqual({ id, email });
    expect(event.auth).toMatchObject({ userId: id, type: "session", source: "human" });
  });
});

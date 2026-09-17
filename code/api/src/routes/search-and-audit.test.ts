import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import { events } from "../events.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";

/**
 * F-API-107 — LIKE wildcard escaping is effective (identical on SQLite/Postgres).
 * F-API-108 — a label-only update is recorded in the audit diff.
 */

const ADMIN_EMAIL = "search-audit-admin@test.local";
const PASSWORD = "SearchAuditPass123!";
let cookie = "";

async function login() {
  await db.insert(users).values({
    id: randomBytes(16).toString("hex"),
    email: ADMIN_EMAIL,
    passwordHash: await argon2.hash(PASSWORD),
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
  cookie = (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
}

function headers() {
  return { Cookie: `session=${cookie}`, "Content-Type": "application/json" };
}

async function createInvariant(title: string) {
  const res = await app.request("/api/v1/invariants", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      title,
      statement: "irrelevant statement",
      severity: "medium",
      assertion: "a",
      failureIndicator: "f",
      referenceUrl: "https://example.com/x",
    }),
  });
  return ((await res.json()) as { id: string }).id;
}

async function search(q: string) {
  const res = await app.request(`/api/v1/invariants?q=${encodeURIComponent(q)}`, {
    headers: headers(),
  });
  return ((await res.json()) as { data: Array<{ id: string; title: string }> }).data;
}

describe("Search escaping & audit diff", () => {
  beforeAll(login);

  it("treats % in the query as a literal, not a wildcard (F-API-107)", async () => {
    const literal = await createInvariant("promo a%b code");
    const decoy = await createInvariant("promo axb code");

    const hits = await search("a%b");
    const ids = hits.map((h) => h.id);

    // The escaped % must match only the literal "a%b", never the wildcarded "axb".
    expect(ids).toContain(literal);
    expect(ids).not.toContain(decoy);
  });

  it("records a label-only change in the audit diff (F-API-108)", async () => {
    const id = await createInvariant("labelled invariant");
    // Seed an initial label so the update is a genuine change.
    await app.request(`/api/v1/invariants/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ labels: { aspect: "i18n" } }),
    });

    const captured: string[][] = [];
    events.on(
      "invariant:updated",
      (data: { record?: { id?: string; fieldsChanged?: string[] } }) => {
        if (data.record?.id === id) captured.push(data.record.fieldsChanged ?? []);
      },
    );

    const res = await app.request(`/api/v1/invariants/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ labels: { aspect: "security" } }),
    });
    expect(res.status).toBe(200);

    expect(captured.length).toBeGreaterThan(0);
    expect(captured.at(-1)).toContain("labels");
  });
});

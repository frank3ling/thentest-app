import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";

/**
 * F-API-139 — list filters actually narrow the result set (not just HTTP 200).
 * F-API-141 — input-validation edge cases return 400.
 */

const ADMIN_EMAIL = "filter-admin@test.local";
const PASSWORD = "FilterTestPass123!";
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

async function create(extra: Record<string, unknown>) {
  const res = await app.request("/api/v1/invariants", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      title: "F",
      statement: "s",
      severity: "medium",
      assertion: "a",
      failureIndicator: "f",
      referenceUrl: "https://example.com/x",
      ...extra,
    }),
  });
  return res;
}

describe("Filter effect & validation edges", () => {
  beforeAll(login);

  it("severity filter returns only matching invariants (F-API-139)", async () => {
    const critical = (
      (await (await create({ title: "crit", severity: "critical" })).json()) as { id: string }
    ).id;
    await create({ title: "low one", severity: "low" });

    const res = await app.request("/api/v1/invariants?severity=critical&limit=200", {
      headers: headers(),
    });
    const data = ((await res.json()) as { data: Array<{ id: string; severity: string }> }).data;

    expect(data.length).toBeGreaterThan(0);
    expect(data.every((d) => d.severity === "critical")).toBe(true);
    expect(data.map((d) => d.id)).toContain(critical);
  });

  it("rejects a non-http referenceUrl (F-API-141)", async () => {
    const res = await create({ referenceUrl: "ftp://example.com/file" });
    expect(res.status).toBe(400);
  });

  it("rejects blanking a required field via PATCH (F-API-141)", async () => {
    const id = ((await (await create({ title: "to-edit" })).json()) as { id: string }).id;
    const res = await app.request(`/api/v1/invariants/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ title: "" }),
    });
    expect(res.status).toBe(400);
  });

  it("rejects an invalid severity value (F-API-141)", async () => {
    const res = await create({ severity: "urgent" });
    expect(res.status).toBe(400);
  });

  it("returns distinct label facets across all invariants (F-FE-052)", async () => {
    await create({ title: "faceted-1", labels: { aspect: "i18n", team: "core" } });
    await create({ title: "faceted-2", labels: { aspect: "security" } });

    // Must resolve to the facets endpoint, not the /:id matcher.
    const res = await app.request("/api/v1/invariants/labels", { headers: headers() });
    expect(res.status).toBe(200);
    const facets = ((await res.json()) as { facets: Record<string, string[]> }).facets;

    expect(Object.keys(facets)).toEqual(expect.arrayContaining(["aspect", "team"]));
    expect(facets.aspect).toEqual(expect.arrayContaining(["i18n", "security"]));
  });
});

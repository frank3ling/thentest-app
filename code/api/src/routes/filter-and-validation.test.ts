import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users, invariants, invariantLabels } from "../persistence/tables.js";
import { eq } from "drizzle-orm";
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

/**
 * PR-141 — the list filters as invariants (INV-MGMT-011) and label facets per status (INV-MGMT-012).
 * Every invariant here carries a run-specific label, so other tests sharing the DB cannot interfere.
 */
describe("List filters (INV-MGMT-011, INV-MGMT-012)", () => {
  const rid = randomBytes(4).toString("hex");
  const ids: Record<string, string> = {};
  const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();

  async function seed(
    name: string,
    severity: string,
    status: string,
    labels: Record<string, string>,
    result?: { lastResult: "passed" | "failed"; lastTestedAt: string },
  ) {
    const res = await create({
      title: `filter-${rid}-${name}`,
      severity,
      labels: { run: rid, ...labels },
    });
    const id = ((await res.json()) as { id: string }).id;
    await db
      .update(invariants)
      .set({ status: status as "active", ...(result ?? {}) })
      .where(eq(invariants.id, id));
    ids[name] = id;
  }

  async function list(query: string, limit = 200): Promise<string[]> {
    const out: string[] = [];
    for (let offset = 0; ; offset += limit) {
      const res = await app.request(
        `/api/v1/invariants?labels.run=${rid}&${query}&limit=${limit}&offset=${offset}`,
        { headers: headers() },
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { data: Array<{ id: string }>; meta: { total: number } };
      out.push(...body.data.map((d) => d.id));
      if (offset + limit >= body.meta.total) break;
    }
    return out;
  }

  const names = (got: string[]) =>
    got.map((id) => Object.keys(ids).find((k) => ids[k] === id) ?? id).sort();

  beforeAll(async () => {
    await login().catch(() => {}); // already logged in by the block above when run together
    await seed(
      "A",
      "critical",
      "active",
      { team: "backend", tier: "1" },
      { lastResult: "passed", lastTestedAt: daysAgo(0) },
    );
    await seed("B", "critical", "active", { team: "backend" });
    await seed(
      "C",
      "high",
      "active",
      { team: "backend", tier: "1" },
      { lastResult: "failed", lastTestedAt: daysAgo(40) },
    );
    await seed("D", "critical", "archived", { team: "backend", tier: "1" });
    await seed(
      "E",
      "low",
      "inactive",
      { team: `frontend-${rid}` },
      { lastResult: "passed", lastTestedAt: daysAgo(10) },
    );
    await seed("F", "medium", "pending", {});
  });

  it("INV-MGMT-011: each filter alone returns exactly the matching invariants", async () => {
    expect(names(await list("status=active"))).toEqual(["A", "B", "C"]);
    expect(names(await list("severity=critical"))).toEqual(["A", "B", "D"]);
    expect(names(await list("lastResult=passed"))).toEqual(["A", "E"]);
    // never-tested invariants are included (B, D, F); C was tested 40 days ago
    expect(names(await list("notTestedSinceDays=30"))).toEqual(["B", "C", "D", "F"]);
    expect(names(await list("labels.tier=1"))).toEqual(["A", "C", "D"]);
  });

  it("INV-MGMT-011: combined filters must all hold (labels are AND)", async () => {
    expect(
      names(await list("status=active&severity=critical&labels.team=backend&labels.tier=1")),
    ).toEqual(["A"]);
    expect(names(await list("severity=critical&labels.team=backend&labels.tier=1"))).toEqual([
      "A",
      "D",
    ]);
  });

  it("INV-MGMT-011: paging yields each matching invariant exactly once", async () => {
    const paged = await list("status=active", 1);
    expect(paged.length).toBe(new Set(paged).size);
    expect(names(paged)).toEqual(["A", "B", "C"]);
  });

  it("INV-MGMT-012: label facets for a status contain exactly the pairs of that status", async () => {
    for (const status of ["active", "archived", "inactive", "pending"] as const) {
      const res = await app.request(`/api/v1/invariants/labels?status=${status}`, {
        headers: headers(),
      });
      expect(res.status).toBe(200);
      const facets = ((await res.json()) as { facets: Record<string, string[]> }).facets;
      const rows = await db
        .selectDistinct({ key: invariantLabels.key, value: invariantLabels.value })
        .from(invariantLabels)
        .innerJoin(invariants, eq(invariants.id, invariantLabels.invariantId))
        .where(eq(invariants.status, status));
      const expected: Record<string, string[]> = {};
      for (const { key, value } of rows) (expected[key] ??= []).push(value);
      for (const k of Object.keys(expected)) expected[k].sort();
      const got = Object.fromEntries(Object.entries(facets).map(([k, v]) => [k, [...v].sort()]));
      expect(got).toEqual(expected);
    }
  });

  it("INV-MGMT-012: an archived-only value is not offered for active", async () => {
    const res = await app.request("/api/v1/invariants/labels?status=active", {
      headers: headers(),
    });
    const facets = ((await res.json()) as { facets: Record<string, string[]> }).facets;
    expect(facets.team).toContain("backend");
    expect(facets.team ?? []).not.toContain(`frontend-${rid}`); // only E (inactive) carries it
  });

  it("rejects an unknown status for label facets with 400", async () => {
    const res = await app.request("/api/v1/invariants/labels?status=deleted", {
      headers: headers(),
    });
    expect(res.status).toBe(400);
  });
});

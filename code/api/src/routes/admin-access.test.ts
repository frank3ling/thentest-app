import { describe, it, expect, beforeAll } from "vitest";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users, invites, systemTokens, passwordResets } from "../persistence/tables.js";

/**
 * INV-AUTH-019 (PR-135): every route under /api/v1/admin answers a system token (API key) and a
 * session of role `user` with 403 and changes nothing. The route list comes from the Hono router
 * itself, so a new admin route without protection fails here.
 */

const PASSWORD = "AdminAccessPassword123!";

async function seedUser(role: "admin" | "user") {
  const id = randomBytes(16).toString("hex");
  const email = `access-${role}-${id.slice(0, 8)}@test.local`;
  await db.insert(users).values({
    id,
    email,
    passwordHash: await argon2.hash(PASSWORD),
    role,
    status: "active",
    failedLoginAttempts: 0,
    isInitialAdmin: false,
    createdAt: new Date().toISOString(),
  });
  return { id, email };
}

async function login(email: string) {
  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const cookie = (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1];
  if (!cookie) throw new Error(`login failed: ${res.status}`);
  return cookie;
}

/** Everything an admin route could change. `lastUsedAt` moves on every authenticated API-key request. */
async function snapshot() {
  const tokens = (await db.select().from(systemTokens)).map(
    ({ lastUsedAt: _ignored, ...rest }) => rest,
  );
  return JSON.stringify({
    users: await db.select().from(users),
    invites: await db.select().from(invites),
    tokens,
    resets: await db.select().from(passwordResets),
  });
}

const adminRoutes = () =>
  app.routes
    .filter((r) => r.method !== "ALL" && r.path.startsWith("/api/v1/admin/"))
    .map((r) => ({ method: r.method, path: r.path }));

describe("Admin routes only for admin sessions (INV-AUTH-019)", () => {
  let adminCookie: string;
  let userCookie: string;
  let apiKey: string;
  let tokenId: string;
  let victimId: string;

  beforeAll(async () => {
    const admin = await seedUser("admin");
    const user = await seedUser("user");
    victimId = (await seedUser("admin")).id;
    adminCookie = await login(admin.email);
    userCookie = await login(user.email);
    const res = await app.request("/api/v1/admin/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `session=${adminCookie}` },
      body: JSON.stringify({ name: "admin-access-test" }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { token: string; id: string };
    apiKey = body.token;
    tokenId = body.id;
  });

  function request(route: { method: string; path: string }, headers: Record<string, string>) {
    const id = route.path.startsWith("/api/v1/admin/tokens") ? tokenId : victimId;
    const url = route.path.replace(":id", id);
    const hasBody = route.method === "POST" || route.method === "PATCH";
    return app.request(url, {
      method: route.method,
      headers: { "Content-Type": "application/json", ...headers },
      body: hasBody
        ? JSON.stringify({ email: "access-probe@test.local", name: "probe" })
        : undefined,
    });
  }

  it("knows the admin routes (sanity: the list is not empty)", () => {
    expect(adminRoutes().length).toBeGreaterThanOrEqual(11);
  });

  it("INV-AUTH-019: an API key gets 403 on every admin route and changes nothing", async () => {
    const before = await snapshot();
    const results: string[] = [];
    for (const route of adminRoutes()) {
      const res = await request(route, { Authorization: `Bearer ${apiKey}` });
      results.push(`${route.method} ${route.path} → ${res.status}`);
    }
    expect(results.filter((r) => !r.endsWith("→ 403"))).toEqual([]);
    expect(await snapshot()).toBe(before);
  });

  it("INV-AUTH-019: a session of role `user` gets 403 on every admin route and changes nothing", async () => {
    const before = await snapshot();
    const results: string[] = [];
    for (const route of adminRoutes()) {
      const res = await request(route, { Cookie: `session=${userCookie}` });
      results.push(`${route.method} ${route.path} → ${res.status}`);
    }
    expect(results.filter((r) => !r.endsWith("→ 403"))).toEqual([]);
    expect(await snapshot()).toBe(before);
  });

  it("INV-AUTH-019: an admin session reaches the admin routes", async () => {
    const res = await app.request("/api/v1/admin/users", {
      headers: { Cookie: `session=${adminCookie}` },
    });
    expect(res.status).toBe(200);
  });
});

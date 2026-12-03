import { describe, it, expect } from "vitest";
import { app } from "../index.js";

/**
 * INV-AUTH-003: only requests with a valid session cookie or system token reach protected
 * endpoints. The route list comes from the Hono router itself (pattern of admin-access.test.ts),
 * so a new route outside the protected prefixes in index.ts fails here unless it is listed below
 * as public — with a reason.
 *
 * Every concrete path (no wildcard) is probed with every method: a method without a handler
 * under a protected prefix must still meet the auth middleware first (401), not leak a 404/405.
 * Exception: under /api/v1/auth the guard sits on the individual route (auth.ts), so a method
 * without a handler answers 404 there and reaches no endpoint; only registered methods count.
 */

/** Public paths and why. Everything else must answer 401 without credentials. */
const PUBLIC: Array<{ path: string; reason: string }> = [
  { path: "/api/v1/health", reason: "liveness probe (INV-DB-006)" },
  { path: "/api/v1/openapi.json", reason: "API description, no data" },
  { path: "/api/v1/auth/login", reason: "how a session is obtained" },
  { path: "/api/v1/auth/logout", reason: "clears the cookie, works without a session" },
  { path: "/api/v1/auth/invite/:token", reason: "the invite token is the credential" },
  { path: "/api/v1/auth/reset/:token", reason: "the reset token is the credential" },
];
// Static files and the SPA fallback are only registered when ./public exists (production
// image); the test run has no ./public, so they do not appear in app.routes.

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/** Concrete paths (no wildcard: those are middleware mounts) with their registered methods. */
function routeMap(): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const r of app.routes) {
    if (r.path.includes("*")) continue;
    const methods = map.get(r.path) ?? new Set<string>();
    methods.add(r.method);
    map.set(r.path, methods);
  }
  return map;
}

function concretePaths(): string[] {
  return [...routeMap().keys()].sort();
}

/** Methods to probe on a path: all, except on per-route-guarded /api/v1/auth paths. */
function methodsFor(path: string): readonly string[] {
  const registered = routeMap().get(path) ?? new Set<string>();
  if (!path.startsWith("/api/v1/auth/") || registered.has("ALL")) return METHODS;
  return METHODS.filter((m) => registered.has(m));
}

const fill = (path: string) => path.replace(/:[A-Za-z]+/g, "dummy-id");

describe("Protected routes need a session or a system token (INV-AUTH-003)", () => {
  it("knows the routes (sanity: protected and public paths are both present)", () => {
    const paths = concretePaths();
    expect(paths.length).toBeGreaterThanOrEqual(20);
    expect(paths).toContain("/api/v1/invariants");
    expect(paths).toContain("/mcp");
    for (const p of PUBLIC) expect(paths).toContain(p.path);
  });

  it("INV-AUTH-003: every non-public route answers 401 without cookie and without bearer", async () => {
    const isPublic = new Set(PUBLIC.map((p) => p.path));
    const results: string[] = [];
    for (const path of concretePaths()) {
      if (isPublic.has(path)) continue;
      for (const method of methodsFor(path)) {
        const res = await app.request(fill(path), {
          method,
          headers: { "Content-Type": "application/json" },
          body: method === "GET" || method === "DELETE" ? undefined : "{}",
        });
        results.push(`${method} ${path} → ${res.status}`);
      }
    }
    expect(results.length).toBeGreaterThan(0);
    expect(results.filter((r) => !r.endsWith("→ 401"))).toEqual([]);
  });

  it("INV-AUTH-003: an invalid bearer token and a forged cookie are not accepted either", async () => {
    const isPublic = new Set(PUBLIC.map((p) => p.path));
    const results: string[] = [];
    for (const path of concretePaths()) {
      if (isPublic.has(path)) continue;
      const forged: Array<Record<string, string>> = [
        { Authorization: "Bearer not-a-real-token" },
        { Cookie: "session=forged.jwt.value" },
      ];
      for (const headers of forged) {
        const method = methodsFor(path)[0];
        const res = await app.request(fill(path), {
          method,
          headers: { "Content-Type": "application/json", ...headers },
          body: method === "GET" || method === "DELETE" ? undefined : "{}",
        });
        results.push(`${method} ${path} ${Object.keys(headers)[0]} → ${res.status}`);
      }
    }
    expect(results.filter((r) => !r.endsWith("→ 401"))).toEqual([]);
  });
});

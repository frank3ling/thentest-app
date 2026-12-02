import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import { hashPassword } from "../services/auth.utils.js";
import { invariantService } from "../services/invariant.service.js";
import { protocolService } from "../services/protocol.service.js";
import type { AuthContext } from "../middleware/auth.middleware.js";
import { randomUUID } from "crypto";

/**
 * REQ-COMPL-006 / INV-COMPL-005 (F-API-179): the protocol list has no filter by person. With
 * `result=failed`, `meta.total` would otherwise be a failure count per person.
 */

const EMAIL = `prot-route-${randomUUID()}@test.local`;
const PASSWORD = "ProtRouteTestPassword123!";
let cookie: string;
let invariantId: string;
const alice: AuthContext = { userId: `alice-${randomUUID()}`, type: "session", source: "human" };
const bob: AuthContext = { userId: `bob-${randomUUID()}`, type: "session", source: "human" };

describe("GET /api/v1/protocol has no per-person filter (REQ-COMPL-006, F-API-179)", () => {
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

    invariantId = (
      await invariantService.createInvariant(
        {
          title: "Per-person filter target",
          statement: "s",
          severity: "low",
          assertion: "a",
          failureIndicator: "f",
          referenceUrl: "https://example.com/r",
        },
        undefined,
        alice,
      )
    ).id;
    await protocolService.createProtocolEntry({ invariantId, result: "failed", notes: "n" }, alice);
    await protocolService.createProtocolEntry({ invariantId, result: "failed", notes: "n" }, bob);
  });

  it("ignores createdBy, so the total is not a count per person", async () => {
    const res = await app.request(
      `/api/v1/protocol?invariantId=${invariantId}&result=failed&createdBy=${alice.userId}`,
      { headers: { Cookie: `session=${cookie}` } },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { meta: { total: number } };
    expect(body.meta.total).toBe(2);
  });
});

describe("POST /api/v1/protocol rejects non-http(s) attachment URLs (REQ-PROT-006, INV-PROT-007)", () => {
  it.each([
    "javascript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html,x",
    "file:///etc/passwd",
    "not a url",
  ])("rejects %j with 400 and creates no entry", async (url) => {
    const res = await app.request("/api/v1/protocol", {
      method: "POST",
      headers: { Cookie: `session=${cookie}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        invariantId,
        result: "passed",
        attachments: [{ url, type: "other" }],
      }),
    });
    expect(res.status).toBe(400);
    // Existing validation error format: zod issues, path as array (attachments.0.url).
    const body = (await res.json()) as {
      details: { path: (string | number)[]; message: string }[];
    };
    expect(body.details).toContainEqual(
      expect.objectContaining({
        path: ["attachments", 0, "url"],
        message: "must be an http(s) URL",
      }),
    );

    const list = await app.request(`/api/v1/protocol?invariantId=${invariantId}&result=passed`, {
      headers: { Cookie: `session=${cookie}` },
    });
    const listBody = (await list.json()) as { meta: { total: number } };
    expect(listBody.meta.total).toBe(0);
  });

  it("accepts an https attachment URL", async () => {
    const res = await app.request("/api/v1/protocol", {
      method: "POST",
      headers: { Cookie: `session=${cookie}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        invariantId,
        result: "not-testable",
        summary: "s",
        attachments: [{ url: "https://example.com/shot.png", type: "image" }],
      }),
    });
    expect(res.status).toBe(201);
  });
});

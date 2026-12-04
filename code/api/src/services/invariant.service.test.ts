import type { Client } from "@libsql/client";
import { describe, it, expect, afterEach, vi } from "vitest";
import { randomUUID } from "crypto";
import { invariantService } from "./invariant.service.js";
import { db } from "../persistence/db.js";
import { users, systemTokens } from "../persistence/tables.js";
import type { AuthContext } from "../auth-context.js";

// INV-DB-007 (F-API-180): listing invariants does a fixed number of queries — labels and
// creator names are resolved in a batch, not per row.
describe("invariantService.listInvariants query count (INV-DB-007)", () => {
  const auth: AuthContext = { userId: "svc-inv-n1", type: "session", source: "human" };

  afterEach(() => vi.restoreAllMocks());

  async function queriesFor(rows: number): Promise<number> {
    const tag = `n1-${randomUUID()}`;
    for (let i = 0; i < rows; i++) {
      await invariantService.createInvariant(
        {
          title: `N+1 ${i}`,
          statement: "s",
          severity: "low",
          assertion: "a",
          failureIndicator: "f",
          referenceUrl: "https://example.com/r",
        },
        { batch: tag, n: String(i) },
        auth,
      );
    }
    const spy = vi.spyOn(libsqlClient(), "execute");
    const { data } = await invariantService.listInvariants(
      { labelFilters: [{ key: "batch", value: tag }] },
      50,
      0,
    );
    expect(data).toHaveLength(rows);
    const count = spy.mock.calls.length;
    spy.mockRestore();
    return count;
  }

  it("uses as many queries for 6 invariants as for 2", async () => {
    expect(await queriesFor(6)).toBe(await queriesFor(2));
  });
});

// db.ts types `db` as LibSQLDatabase, which hides the underlying client the driver queries through.
function libsqlClient(): Client {
  return (db as unknown as { $client: Client }).$client;
}

// D3 (HITL, INV-MCP-004, INV-AUTH-009): only a human session changes a status. The REST route
// enforces it with requireSession; the service enforces it too, so a future caller (another
// MCP tool, a script) cannot skip it.
describe("invariantService.changeStatus requires a human session (D3)", () => {
  it.each([
    { userId: "token:svc-hitl", type: "system-token", source: "ai" },
    { userId: "token:svc-hitl", type: "mcp", source: "ai" },
  ] as AuthContext[])("rejects $type with 403 and leaves the status unchanged", async (auth) => {
    const human: AuthContext = { userId: "svc-hitl-human", type: "session", source: "human" };
    const inv = await invariantService.createInvariant(
      {
        title: "HITL",
        statement: "s",
        severity: "low",
        assertion: "a",
        failureIndicator: "f",
        referenceUrl: "https://example.com/hitl",
      },
      undefined,
      human,
    );
    await expect(invariantService.changeStatus(inv.id, "active", auth)).rejects.toMatchObject({
      statusCode: 403,
      message: "Status changes require a human session",
    });
    expect((await invariantService.getInvariant(inv.id))?.status).toBe("pending");
  });
});

// F-API-199: surviving mutants of the second full mutation run (2026-12-04).
describe("F-API-199: invariantService error texts and creator display", () => {
  const human: AuthContext = { userId: "svc-f199-human", type: "session", source: "human" };
  const fields = {
    title: "F-API-199",
    statement: "s",
    severity: "low" as const,
    assertion: "a",
    failureIndicator: "f",
    referenceUrl: "https://example.com/f199",
  };

  it("updateInvariant on an unknown id is 404 'Not found'", async () => {
    await expect(
      invariantService.updateInvariant(randomUUID(), { title: "x" }, undefined, human),
    ).rejects.toMatchObject({ statusCode: 404, message: "Not found" });
  });

  it("changeStatus on an unknown id is 404 'Not found' for a human session", async () => {
    await expect(
      invariantService.changeStatus(randomUUID(), "active", human),
    ).rejects.toMatchObject({ statusCode: 404, message: "Not found" });
  });

  it("listInvariants shows the creator's email and a system token's name, not the raw id", async () => {
    const userId = randomUUID();
    const email = `f199-${userId.slice(0, 8)}@test.local`;
    const tokenId = randomUUID();
    const now = new Date().toISOString();
    await db.insert(users).values({
      id: userId,
      email,
      passwordHash: "x",
      role: "admin",
      status: "active",
      failedLoginAttempts: 0,
      isInitialAdmin: false,
      createdAt: now,
    });
    await db.insert(systemTokens).values({
      id: tokenId,
      name: "f199-token",
      tokenHash: randomUUID(),
      tokenSuffix: "f199",
      createdBy: userId,
      expiresAt: null,
      createdAt: now,
    });
    const tag = `f199-${randomUUID()}`;
    await invariantService.createInvariant(
      fields,
      { f199: tag, by: "user" },
      {
        userId,
        type: "session",
        source: "human",
      },
    );
    await invariantService.createInvariant(
      fields,
      { f199: tag, by: "token" },
      {
        userId: `token:${tokenId}`,
        type: "system-token",
        source: "ai",
      },
    );

    const { data } = await invariantService.listInvariants(
      { labelFilters: [{ key: "f199", value: tag }] },
      50,
      0,
    );
    const display = Object.fromEntries(data.map((r) => [r.labels.by, r.createdByDisplay]));
    expect(display).toEqual({ user: email, token: "Agent with f199-token" });
  });
});

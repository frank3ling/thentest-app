import type { Client } from "@libsql/client";
import { describe, it, expect, afterEach, vi } from "vitest";
import { randomUUID } from "crypto";
import { invariantService } from "./invariant.service.js";
import { db } from "../persistence/db.js";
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
    await expect(
      invariantService.changeStatus(inv.id, "active", undefined, auth),
    ).rejects.toMatchObject({
      statusCode: 403,
    });
    expect((await invariantService.getInvariant(inv.id))?.status).toBe("pending");
  });
});

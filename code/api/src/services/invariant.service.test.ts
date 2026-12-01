import type { Client } from "@libsql/client";
import { describe, it, expect, afterEach, vi } from "vitest";
import { randomUUID } from "crypto";
import { invariantService } from "./invariant.service.js";
import { db } from "../persistence/db.js";
import type { AuthContext } from "../middleware/auth.middleware.js";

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

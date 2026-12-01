import type { Client } from "@libsql/client";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import { protocolService } from "./protocol.service.js";
import { invariantService } from "./invariant.service.js";
import type { AuthContext } from "../middleware/auth.middleware.js";
import { invariantRepository } from "../repositories/invariant.repository.js";
import { db } from "../persistence/db.js";
import { protocolLabels } from "../persistence/tables.js";

// PR-124, Vorschlag 7 — sessionId/release become label filters in the service, so the
// REST route and the MCP tool pass them through instead of building filters themselves.
describe("protocolService.listProtocolEntries session/release filters (PR-124)", () => {
  const auth: AuthContext = { userId: "svc-test", type: "session", source: "human" };
  const session = `sess-${randomUUID()}`;
  const release = `rel-${randomUUID()}`;
  let invariantId: string;

  beforeAll(async () => {
    const inv = await invariantService.createInvariant(
      {
        title: "Filter target",
        statement: "s",
        severity: "low",
        assertion: "a",
        failureIndicator: "f",
        referenceUrl: "https://example.com/r",
      },
      undefined,
      auth,
    );
    invariantId = inv.id;
    await protocolService.createProtocolEntry(
      { invariantId, result: "passed", sessionId: session, release },
      auth,
    );
    await protocolService.createProtocolEntry(
      { invariantId, result: "passed", sessionId: session },
      auth,
    );
    await protocolService.createProtocolEntry({ invariantId, result: "passed" }, auth);
  });

  it("filters by sessionId", async () => {
    const { total } = await protocolService.listProtocolEntries(
      { invariantId, sessionId: session },
      50,
      0,
    );
    expect(total).toBe(2);
  });

  it("filters by release, combined with sessionId", async () => {
    const { total } = await protocolService.listProtocolEntries(
      { invariantId, sessionId: session, release },
      50,
      0,
    );
    expect(total).toBe(1);
  });
});

// INV-PROT-005 (F-API-180): a failing denormalization rolls back the protocol entry and its
// labels — no protocol without the matching invariant update.
describe("protocolService.createProtocolEntry atomicity (INV-PROT-005)", () => {
  const auth: AuthContext = { userId: "svc-atomic", type: "session", source: "human" };

  afterEach(() => vi.restoreAllMocks());

  it("leaves neither entry nor labels behind when the invariant update fails", async () => {
    const inv = await invariantService.createInvariant(
      {
        title: "Atomic target",
        statement: "s",
        severity: "low",
        assertion: "a",
        failureIndicator: "f",
        referenceUrl: "https://example.com/r",
      },
      undefined,
      auth,
    );
    vi.spyOn(invariantRepository, "updateDenormalization").mockRejectedValueOnce(new Error("boom"));

    await expect(
      protocolService.createProtocolEntry(
        { invariantId: inv.id, result: "passed", labels: { run: "atomic" } },
        auth,
      ),
    ).rejects.toThrow("boom");

    const { total } = await protocolService.listProtocolEntries({ invariantId: inv.id }, 50, 0);
    expect(total).toBe(0);
    const orphanLabels = await db
      .select()
      .from(protocolLabels)
      .where(and(eq(protocolLabels.key, "run"), eq(protocolLabels.value, "atomic")))
      .all();
    expect(orphanLabels).toHaveLength(0);
    const after = await invariantService.getInvariant(inv.id);
    expect(after).not.toBeNull();
    expect(after?.lastResult).toBeNull();
  });
});

// INV-DB-007 (F-API-180): listing does a fixed number of queries, however many rows come back.
describe("protocolService.listProtocolEntries query count (INV-DB-007)", () => {
  const auth: AuthContext = { userId: "svc-n1", type: "session", source: "human" };

  afterEach(() => vi.restoreAllMocks());

  async function queriesFor(rows: number): Promise<number> {
    const inv = await invariantService.createInvariant(
      {
        title: `N+1 target ${rows}`,
        statement: "s",
        severity: "low",
        assertion: "a",
        failureIndicator: "f",
        referenceUrl: "https://example.com/r",
      },
      undefined,
      auth,
    );
    for (let i = 0; i < rows; i++) {
      await protocolService.createProtocolEntry(
        { invariantId: inv.id, result: "passed", labels: { n: String(i) } },
        auth,
      );
    }
    const spy = vi.spyOn(libsqlClient(), "execute");
    const { data } = await protocolService.listProtocolEntries({ invariantId: inv.id }, 50, 0);
    expect(data).toHaveLength(rows);
    const count = spy.mock.calls.length;
    spy.mockRestore();
    return count;
  }

  it("uses as many queries for 6 entries as for 2", async () => {
    expect(await queriesFor(6)).toBe(await queriesFor(2));
  });
});

// F-API-181: pins the current behaviour before createProtocolEntry and queryAndCount are split up.
describe("protocolService create/list behaviour", () => {
  const auth: AuthContext = { userId: `svc-pin-${randomUUID()}`, type: "session", source: "human" };
  let invId: string;
  let otherInvId: string;

  beforeAll(async () => {
    const make = async (severity: "critical" | "low") =>
      (
        await invariantService.createInvariant(
          {
            title: `Pin ${severity}`,
            statement: "s",
            severity,
            assertion: "a",
            failureIndicator: "f",
            referenceUrl: "https://example.com/r",
          },
          undefined,
          auth,
        )
      ).id;
    invId = await make("critical");
    otherInvId = await make("low");
  });

  it("turns agent, sessionId, release and context into labels; explicit labels win", async () => {
    const entry = await protocolService.createProtocolEntry(
      {
        invariantId: invId,
        result: "passed",
        agent: "a1",
        sessionId: "s1",
        release: "r1",
        context: { browser: "firefox", os: "linux" },
        labels: { agent: "explicit", "context.os": "explicit-os" },
      },
      auth,
    );
    expect(entry.labels).toEqual({
      agent: "explicit",
      session: "s1",
      release: "r1",
      "context.browser": "firefox",
      "context.os": "explicit-os",
    });
  });

  it("filters by severity, creator and tested-at window", async () => {
    const creator: AuthContext = { ...auth, userId: `svc-creator-${randomUUID()}` };
    await protocolService.createProtocolEntry({ invariantId: invId, result: "failed" }, creator);
    await protocolService.createProtocolEntry(
      { invariantId: otherInvId, result: "failed" },
      creator,
    );

    const bySeverity = await protocolService.listProtocolEntries(
      { createdBy: creator.userId, severity: "critical" },
      50,
      0,
    );
    expect(bySeverity.total).toBe(1);
    expect(bySeverity.data.map((e) => e.invariantId)).toEqual([invId]);

    const byCreator = await protocolService.listProtocolEntries(
      { createdBy: creator.userId },
      50,
      0,
    );
    expect(byCreator.total).toBe(2);

    const future = new Date(Date.now() + 86_400_000).toISOString();
    const past = new Date(Date.now() - 86_400_000).toISOString();
    const after = (testedAfter: string) =>
      protocolService.listProtocolEntries({ createdBy: creator.userId, testedAfter }, 50, 0);
    const before = (testedBefore: string) =>
      protocolService.listProtocolEntries({ createdBy: creator.userId, testedBefore }, 50, 0);
    expect((await after(past)).total).toBe(2);
    expect((await after(future)).total).toBe(0);
    expect((await before(future)).total).toBe(2);
    expect((await before(past)).total).toBe(0);
  });
});

// db.ts types `db` as LibSQLDatabase, which hides the underlying client the driver queries through.
function libsqlClient(): Client {
  return (db as unknown as { $client: Client }).$client;
}

import { describe, it, expect, beforeAll } from "vitest";
import { randomUUID } from "crypto";
import { protocolService } from "./protocol.service.js";
import { invariantService } from "./invariant.service.js";
import type { AuthContext } from "../middleware/auth.middleware.js";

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

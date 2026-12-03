import { describe, it, expect, beforeAll } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { eq } from "drizzle-orm";
import { createMcpServer } from "./server.js";
import { db } from "../persistence/db.js";
import { users, invariants, protocolEntries } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";

/**
 * F-API-135 — AI-edit guardrails enforced through the actual MCP client:
 * - required fields cannot be blanked via update_invariant (min(1), F-API-117)
 * - archived invariants cannot be edited via MCP (service-level 409)
 */

class InMemoryTransport implements Transport {
  other?: InMemoryTransport;
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;
  async start(): Promise<void> {}
  async close(): Promise<void> {
    this.onclose?.();
  }
  async send(message: JSONRPCMessage): Promise<void> {
    setTimeout(() => this.other?.onmessage?.(message), 0);
  }
}

function pair(): [InMemoryTransport, InMemoryTransport] {
  const a = new InMemoryTransport();
  const b = new InMemoryTransport();
  a.other = b;
  b.other = a;
  return [a, b];
}

async function createInvariant(client: Client, title = "Guardrail invariant") {
  const res: any = await client.callTool({
    name: "create_invariant",
    arguments: {
      title,
      statement: "The system must hold.",
      severity: "high",
      assertion: "ok",
      failureIndicator: "not ok",
      referenceUrl: "https://example.com/req",
    },
  });
  return JSON.parse(res.content[0].text);
}

describe("MCP AI-edit guardrails (F-API-135)", () => {
  let client: Client;

  beforeAll(async () => {
    const existing = await db.select().from(users).limit(1);
    if (existing.length === 0) {
      await db.insert(users).values({
        id: randomBytes(16).toString("hex"),
        email: "admin@guardrails.test",
        passwordHash: await argon2.hash("Password123!"),
        role: "admin",
        status: "active",
        failedLoginAttempts: 0,
        isInitialAdmin: true,
        createdAt: new Date().toISOString(),
      });
    }
    const server = createMcpServer();
    const [ct, st] = pair();
    await server.connect(st);
    client = new Client({ name: "guardrail-client", version: "1.0.0" }, { capabilities: {} });
    await client.connect(ct);
  });

  it("rejects blanking a required field (empty title)", async () => {
    const inv = await createInvariant(client);
    const res: any = await client.callTool({
      name: "update_invariant",
      arguments: { id: inv.id, title: "" },
    });
    expect(res.isError).toBe(true);
  });

  it("rejects blanking a required field (empty assertion)", async () => {
    const inv = await createInvariant(client);
    const res: any = await client.callTool({
      name: "update_invariant",
      arguments: { id: inv.id, assertion: "" },
    });
    expect(res.isError).toBe(true);
  });

  it("rejects editing an archived invariant via MCP", async () => {
    const inv = await createInvariant(client, "To be archived");
    // Status transitions are human-only (D3), so archive directly at the data layer.
    await db.update(invariants).set({ status: "archived" }).where(eq(invariants.id, inv.id));

    const res: any = await client.callTool({
      name: "update_invariant",
      arguments: { id: inv.id, title: "New title" },
    });
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text.toLowerCase()).toContain("archived");
  });

  // INV-MCP-004, F-API-149 — a status field must be explicitly rejected, not silently
  // dropped: an agent that never gets told why its status change had no effect can't
  // learn that status transitions require a human session.
  it("explicitly rejects a status field with a human-session error (INV-MCP-004)", async () => {
    const inv = await createInvariant(client, "Status-guarded invariant");
    const res: any = await client.callTool({
      name: "update_invariant",
      arguments: { id: inv.id, status: "archived" },
    });
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text.toLowerCase()).toContain("human session");

    const fresh = await db.select().from(invariants).where(eq(invariants.id, inv.id));
    expect(fresh[0].status).toBe("pending");
  });

  // F-API-164 — update_invariant is a partial update of all editable fields
  // (mcp.md § Tools Nr. 4); referenceUrl must not be dropped silently.
  it("updates referenceUrl via update_invariant", async () => {
    const inv = await createInvariant(client, "Reference to fix");
    const res: any = await client.callTool({
      name: "update_invariant",
      arguments: { id: inv.id, referenceUrl: "https://example.com/corrected" },
    });
    expect(res.isError).toBeFalsy();
    const fresh = await db.select().from(invariants).where(eq(invariants.id, inv.id));
    expect(fresh[0].referenceUrl).toBe("https://example.com/corrected");
  });

  it("rejects a non-http referenceUrl via update_invariant", async () => {
    const inv = await createInvariant(client, "Reference guard");
    const res: any = await client.callTool({
      name: "update_invariant",
      arguments: { id: inv.id, referenceUrl: "javascript:alert(1)" },
    });
    expect(res.isError).toBe(true);
    const fresh = await db.select().from(invariants).where(eq(invariants.id, inv.id));
    expect(fresh[0].referenceUrl).toBe("https://example.com/req");
  });

  // INV-MCP-003 (PR-122) — an MCP update keeps source and records the token in updatedBy.
  it("keeps source and sets updatedBy on update via MCP (INV-MCP-003)", async () => {
    const tokenServer = createMcpServer("tok-mcp-003");
    const [ct, st] = pair();
    await tokenServer.connect(st);
    const tokenClient = new Client(
      { name: "mcp-003-client", version: "1.0.0" },
      { capabilities: {} },
    );
    await tokenClient.connect(ct);

    const inv = await createInvariant(tokenClient, "Human origin");
    await db.update(invariants).set({ source: "human" }).where(eq(invariants.id, inv.id));
    const res: any = await tokenClient.callTool({
      name: "update_invariant",
      arguments: { id: inv.id, title: "Edited by agent" },
    });
    expect(res.isError).toBeFalsy();
    const fresh = await db.select().from(invariants).where(eq(invariants.id, inv.id));
    expect(fresh[0].source).toBe("human");
    expect(fresh[0].updatedBy).toBe("token:tok-mcp-003");
  });

  // PR-136 (F-API-188, F-API-190): the same promises over MCP.
  it("INV-MGMT-008: create_invariant ignores createdAt, createdBy and source in the arguments", async () => {
    const before = Date.now();
    const res: any = await client.callTool({
      name: "create_invariant",
      arguments: {
        title: "Forged authorship",
        statement: "The system must hold.",
        severity: "high",
        assertion: "ok",
        failureIndicator: "not ok",
        referenceUrl: "https://example.com/req",
        createdBy: "forged-user",
        createdAt: "2000-01-01T00:00:00.000Z",
        source: "human",
      },
    });
    const { id } = JSON.parse(res.content[0].text);
    const [row] = await db.select().from(invariants).where(eq(invariants.id, id));
    expect(row.createdBy).not.toBe("forged-user");
    expect(Date.parse(row.createdAt)).toBeGreaterThanOrEqual(before - 1000);
    expect(row.source).toBe("ai");
  });

  it("INV-PROT-008: create_protocol_entry ignores createdAt, createdBy, testedAt and source", async () => {
    const inv = await createInvariant(client, "Protocol authorship");
    const before = Date.now();
    const res: any = await client.callTool({
      name: "create_protocol_entry",
      arguments: {
        invariantId: inv.id,
        result: "passed",
        createdBy: "forged-user",
        createdAt: "2000-01-01T00:00:00.000Z",
        testedAt: "2000-01-01T00:00:00.000Z",
        source: "human",
      },
    });
    expect(res.isError).toBeFalsy();
    const { id } = JSON.parse(res.content[0].text);
    const [row] = await db.select().from(protocolEntries).where(eq(protocolEntries.id, id));
    expect(row.createdBy).not.toBe("forged-user");
    expect(Date.parse(row.createdAt)).toBeGreaterThanOrEqual(before - 1000);
    expect(Date.parse(row.testedAt)).toBeGreaterThanOrEqual(before - 1000);
    expect(row.source).toBe("ai");
  });

  const summaryCases: Array<{ result: string; summary?: string; label: string }> = [
    { result: "failed", label: "failed without summary" },
    { result: "not-testable", label: "not-testable without summary" },
    { result: "failed", summary: "   ", label: "failed with a whitespace-only summary" },
    {
      result: "not-testable",
      summary: "   ",
      label: "not-testable with a whitespace-only summary",
    },
  ];
  for (const { result, summary, label } of summaryCases) {
    it(`INV-PROT-002: create_protocol_entry ${label} is an error result and creates no entry`, async () => {
      const inv = await createInvariant(client, `Summary guard ${label}`);
      const res: any = await client.callTool({
        name: "create_protocol_entry",
        arguments: { invariantId: inv.id, result, ...(summary !== undefined && { summary }) },
      });
      expect(res.isError).toBe(true);
      const rows = await db
        .select()
        .from(protocolEntries)
        .where(eq(protocolEntries.invariantId, inv.id));
      expect(rows).toHaveLength(0);
    });
  }

  for (const field of ["title", "statement", "assertion", "failureIndicator", "referenceUrl"]) {
    it(`INV-MGMT-009: update_invariant with an empty ${field} fails and changes nothing`, async () => {
      const inv = await createInvariant(client, `Blank ${field}`);
      const [before] = await db.select().from(invariants).where(eq(invariants.id, inv.id));
      const res: any = await client.callTool({
        name: "update_invariant",
        arguments: { id: inv.id, [field]: "" },
      });
      expect(res.isError).toBe(true);
      const [after] = await db.select().from(invariants).where(eq(invariants.id, inv.id));
      expect(after).toEqual(before);
    });
  }
});

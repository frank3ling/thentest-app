import { describe, it, expect, beforeAll, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { createMcpServer } from "./server.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";
import { invariantService } from "../services/invariant.service.js";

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
    setTimeout(() => {
      this.other?.onmessage?.(message);
    }, 0);
  }
}

function createTransportPair(): [InMemoryTransport, InMemoryTransport] {
  const t1 = new InMemoryTransport();
  const t2 = new InMemoryTransport();
  t1.other = t2;
  t2.other = t1;
  return [t1, t2];
}

describe("MCP Server Integration Tests", () => {
  let client: Client;
  let serverTransport: InMemoryTransport;
  let clientTransport: InMemoryTransport;

  beforeAll(async () => {
    // Seed initial admin user if not present (required by services)
    const existing = await db.select().from(users).limit(1);
    if (existing.length === 0) {
      const hash = await argon2.hash("Password123!");
      await db.insert(users).values({
        id: randomBytes(16).toString("hex"),
        email: "admin@mcp.test",
        passwordHash: hash,
        role: "admin",
        status: "active",
        failedLoginAttempts: 0,
        isInitialAdmin: true,
        createdAt: new Date().toISOString(),
      });
    }

    const server = createMcpServer();
    const [t1, t2] = createTransportPair();
    clientTransport = t1;
    serverTransport = t2;

    await server.connect(serverTransport);

    client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
    await client.connect(clientTransport);
  });

  it("INV-MCP-004: lists exactly the seven tools, none for status transitions", async () => {
    const response = await client.listTools();
    expect(response.tools).toBeDefined();
    // Exactly these seven (mcp.md § Tools); in particular no status-transition or archive tool
    // (INV-MCP-004) — a new tool must be added here deliberately.
    const toolNames = response.tools.map((t) => t.name).sort();
    expect(toolNames).toEqual(
      [
        "create_invariant",
        "create_protocol_entry",
        "get_invariant",
        "get_protocol_entry",
        "list_invariants",
        "list_protocol_entries",
        "update_invariant",
      ].sort(),
    );
  });

  it("should list available prompts", async () => {
    const response = await client.listPrompts();
    expect(response.prompts).toBeDefined();
    const promptNames = response.prompts.map((p) => p.name);
    expect(promptNames).toContain("reporting_instructions");
    expect(promptNames).toContain("migrate_testcases");
    expect(promptNames).toContain("draft_invariants");
    expect(promptNames).toContain("analyze_failures");
    expect(promptNames).toContain("explain_invariant");
  });

  it("should fall back to hardcoded prompts when files are missing", async () => {
    const fs = await import("node:fs");
    const existsSpy = vi.spyOn(fs.default || fs, "existsSync").mockReturnValue(false);

    try {
      const prompts = [
        "reporting_instructions",
        "migrate_testcases",
        "draft_invariants",
        "analyze_failures",
        "explain_invariant",
      ];
      for (const name of prompts) {
        const response = await client.getPrompt({ name, arguments: {} });
        expect(response.messages).toBeDefined();
        expect((response.messages[0].content as any).text).toBeDefined();
      }
    } finally {
      existsSpy.mockRestore();
    }
  });

  it("should manage invariants and protocol entries via tools", async () => {
    // 1. Create Invariant
    const createResult: any = await client.callTool({
      name: "create_invariant",
      arguments: {
        title: "MCP Invariant",
        statement: "The system must process MCP requests.",
        severity: "high",
        assertion: "response.status === 200",
        failureIndicator: "response.status !== 200",
        referenceUrl: "https://modelcontextprotocol.io",
      },
    });

    expect(createResult.isError).toBeUndefined();
    const textContent = createResult.content[0];
    expect(textContent.type).toBe("text");
    const createdInvariant = JSON.parse((textContent as any).text);
    expect(createdInvariant.id).toBeDefined();
    expect(createdInvariant.status).toBe("pending");
    expect(createdInvariant.source).toBe("ai");
    expect(createdInvariant.createdBy).toBe("mcp-agent");

    const invariantId = createdInvariant.id;

    // 2. Get Invariant
    const getResult: any = await client.callTool({
      name: "get_invariant",
      arguments: { id: invariantId },
    });
    expect(getResult.isError).toBeUndefined();
    const retrieved = JSON.parse((getResult.content[0] as any).text);
    expect(retrieved.id).toBe(invariantId);
    expect(retrieved.title).toBe("MCP Invariant");

    // 3. Update Invariant
    const updateResult: any = await client.callTool({
      name: "update_invariant",
      arguments: {
        id: invariantId,
        title: "Updated MCP Invariant",
        severity: "critical",
      },
    });
    expect(updateResult.isError).toBeUndefined();
    const updated = JSON.parse((updateResult.content[0] as any).text);
    expect(updated.title).toBe("Updated MCP Invariant");
    expect(updated.severity).toBe("critical");

    // 4. List Invariants
    const listResult: any = await client.callTool({
      name: "list_invariants",
      arguments: { status: "pending" },
    });
    expect(listResult.isError).toBeUndefined();
    const list = JSON.parse((listResult.content[0] as any).text);
    expect(Array.isArray(list.data)).toBe(true);
    expect(list.data.some((item: any) => item.id === invariantId)).toBe(true);

    // 5. Create Protocol Entry
    const createProtocolResult: any = await client.callTool({
      name: "create_protocol_entry",
      arguments: {
        invariantId: invariantId,
        result: "passed",
        summary: "Verified successfully via in-memory MCP tool.",
        labels: { runner: "vitest-mcp" },
      },
    });
    expect(createProtocolResult.isError).toBeUndefined();
    const protocolEntry = JSON.parse((createProtocolResult.content[0] as any).text);
    expect(protocolEntry.id).toBeDefined();
    expect(protocolEntry.result).toBe("passed");
    expect(protocolEntry.source).toBe("ai");
    expect(protocolEntry.createdBy).toBe("mcp-agent");

    const protocolEntryId = protocolEntry.id;

    // 6. Get Protocol Entry
    const getProtocolResult: any = await client.callTool({
      name: "get_protocol_entry",
      arguments: { id: protocolEntryId },
    });
    expect(getProtocolResult.isError).toBeUndefined();
    const retrievedEntry = JSON.parse((getProtocolResult.content[0] as any).text);
    expect(retrievedEntry.id).toBe(protocolEntryId);
    expect(retrievedEntry.invariantId).toBe(invariantId);

    // 7. List Protocol Entries
    const listProtocolResult: any = await client.callTool({
      name: "list_protocol_entries",
      arguments: { invariantId: invariantId },
    });
    expect(listProtocolResult.isError).toBeUndefined();
    const entriesList = JSON.parse((listProtocolResult.content[0] as any).text);
    expect(Array.isArray(entriesList.data)).toBe(true);
    expect(entriesList.data.some((item: any) => item.id === protocolEntryId)).toBe(true);

    // 8. Get non-existent Protocol Entry (covers line 258)
    const getNonExistentResult: any = await client.callTool({
      name: "get_protocol_entry",
      arguments: { id: "00000000-0000-0000-0000-000000000000" },
    });
    expect(getNonExistentResult.isError).toBe(true);
    expect((getNonExistentResult.content[0] as any).text).toContain("not found");

    // 9. List Protocol Entries with sessionId (covers line 289)
    const listWithSessionResult: any = await client.callTool({
      name: "list_protocol_entries",
      arguments: { sessionId: "session-123" },
    });
    expect(listWithSessionResult.isError).toBeUndefined();
  });

  it("should return detailed errors on invalid arguments", async () => {
    const result: any = await client.callTool({
      name: "create_invariant",
      arguments: {
        title: "Invalid",
        // missing required fields: statement, severity, assertion, failureIndicator, referenceUrl
      },
    });
    expect(result.isError).toBe(true);
    // Every missing field is named — independent of the validator's wording.
    const text = (result.content[0] as any).text as string;
    for (const field of [
      "statement",
      "severity",
      "assertion",
      "failureIndicator",
      "referenceUrl",
    ]) {
      expect(text).toContain(field);
    }
  });

  it("rejects a non-http(s) attachment URL without creating an entry (REQ-PROT-006, INV-PROT-007)", async () => {
    const created: any = await client.callTool({
      name: "create_invariant",
      arguments: {
        title: "Attachment URL target",
        statement: "s",
        severity: "low",
        assertion: "a",
        failureIndicator: "f",
        referenceUrl: "https://example.com/attachment-url",
      },
    });
    const invariantId = JSON.parse((created.content[0] as any).text).id as string;

    const result: any = await client.callTool({
      name: "create_protocol_entry",
      arguments: {
        invariantId,
        result: "passed",
        attachments: [{ url: "data:text/html,x", type: "other" }],
      },
    });
    expect(result.isError).toBe(true);
    expect((result.content[0] as any).text).toContain("must be an http(s) URL");

    const list: any = await client.callTool({
      name: "list_protocol_entries",
      arguments: { invariantId },
    });
    expect(JSON.parse((list.content[0] as any).text).data).toHaveLength(0);
  });
  it("rejects a result for an archived invariant without creating an entry (INV-PROT-009)", async () => {
    const created: any = await client.callTool({
      name: "create_invariant",
      arguments: {
        title: "Archived MCP target",
        statement: "s",
        severity: "low",
        assertion: "a",
        failureIndicator: "f",
        referenceUrl: "https://example.com/archived-mcp",
      },
    });
    const invariantId = JSON.parse((created.content[0] as any).text).id as string;
    // MCP has no status tool (HITL); archiving is a human step.
    await invariantService.changeStatus(invariantId, "archived", {
      userId: "human-archiver",
      type: "session",
      source: "human",
    });
    const getInv = async () =>
      JSON.parse(
        ((await client.callTool({ name: "get_invariant", arguments: { id: invariantId } })) as any)
          .content[0].text,
      );
    const before = await getInv();

    const result: any = await client.callTool({
      name: "create_protocol_entry",
      arguments: { invariantId, result: "passed" },
    });
    expect(result.isError).toBe(true);
    expect((result.content[0] as any).text).toMatch(/archived/i);
    expect(await getInv()).toEqual(before);

    const list: any = await client.callTool({
      name: "list_protocol_entries",
      arguments: { invariantId },
    });
    expect(JSON.parse((list.content[0] as any).text).data).toHaveLength(0);
  });
});

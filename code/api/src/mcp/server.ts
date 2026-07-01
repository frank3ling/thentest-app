import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { invariantService } from "../services/invariant.service.js";
import { protocolService } from "../services/protocol.service.js";

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "invariants-system",
    version: "0.1.0",
  });

  const mcpAuth = { userId: "mcp-agent", type: "mcp", source: "ai" };

  function sanitizeMcpError(e: any): string {
    if (e.statusCode && e.statusCode < 500) {
      return e.message;
    }
    console.error("[mcp error]", e);
    return "An internal tool execution error occurred";
  }

  // --- Tool: create_invariant ---
  server.tool(
    "create_invariant",
    "Create a new invariant. Returns the created invariant with generated ID and status 'pending'.",
    {
      title: z.string().describe("Short title for the invariant"),
      statement: z.string().describe("The invariant statement — one sentence, timeless"),
      severity: z.enum(["critical", "high", "medium", "low"]),
      assertion: z.string().describe("What exactly counts as fulfilled — machine-readable"),
      failureIndicator: z.string().describe("Symptoms when the invariant is violated"),
      referenceUrl: z
        .string()
        .url()
        .describe("URL to the source requirement (Jira, Git, Confluence)"),
      precondition: z.string().optional().describe("System state required for verification"),
      verificationHint: z.string().optional().describe("Possible path to verify"),
      labels: z.record(z.string()).optional().describe("Key-value labels for categorization"),
    },
    async (params) => {
      const { labels, ...fields } = params;
      try {
        const record = await invariantService.createInvariant(fields, labels, mcpAuth);
        return { content: [{ type: "text", text: JSON.stringify(record, null, 2) }] };
      } catch (e: any) {
        return {
          content: [{ type: "text", text: sanitizeMcpError(e) }],
          isError: true,
        };
      }
    },
  );

  // --- Tool: list_invariants ---
  server.tool(
    "list_invariants",
    "List invariants with optional filters. Returns paginated results.",
    {
      status: z
        .enum(["pending", "active", "inactive", "archived"])
        .optional()
        .describe("Filter by status"),
      severity: z.enum(["critical", "high", "medium", "low"]).optional(),
      lastResult: z.enum(["passed", "failed", "not-testable"]).optional(),
      labels: z.record(z.string()).optional().describe("Filter by labels (all must match)"),
      q: z.string().optional().describe("Fulltext search over title and statement"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(200)
        .optional()
        .describe("Max results (default 50, max 200)"),
      offset: z.number().int().min(0).optional().describe("Pagination offset"),
    },
    async (params) => {
      const limit = Math.min(params.limit ?? 50, 200);
      const offset = params.offset ?? 0;

      const labelFilters: Array<{ key: string; value: string }> = [];
      if (params.labels) {
        for (const [key, value] of Object.entries(params.labels)) {
          labelFilters.push({ key, value });
        }
      }

      try {
        const { data } = await invariantService.listInvariants(
          {
            status: params.status,
            severity: params.severity,
            lastResult: params.lastResult,
            q: params.q,
            labelFilters,
          },
          limit,
          offset,
        );

        return {
          content: [{ type: "text", text: JSON.stringify({ data, limit, offset }, null, 2) }],
        };
      } catch (e: any) {
        return {
          content: [{ type: "text", text: sanitizeMcpError(e) }],
          isError: true,
        };
      }
    },
  );

  // --- Tool: get_invariant ---
  server.tool(
    "get_invariant",
    "Get a single invariant by ID.",
    {
      id: z.string().describe("Invariant ID (e.g. INV-MGMT-001)"),
    },
    async (params) => {
      try {
        const result = await invariantService.getInvariant(params.id);
        if (!result) {
          return { content: [{ type: "text", text: "Not found" }], isError: true };
        }
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return {
          content: [{ type: "text", text: sanitizeMcpError(e) }],
          isError: true,
        };
      }
    },
  );

  // --- Tool: update_invariant ---
  server.tool(
    "update_invariant",
    "Update fields of an invariant (partial update). Cannot update archived invariants.",
    {
      id: z.string().describe("Invariant ID"),
      title: z.string().optional(),
      statement: z.string().optional(),
      severity: z.enum(["critical", "high", "medium", "low"]).optional(),
      assertion: z.string().optional(),
      failureIndicator: z.string().optional(),
      precondition: z.string().optional(),
      verificationHint: z.string().optional(),
      labels: z
        .record(z.string())
        .optional()
        .describe("Key-value labels (replaces all existing labels)"),
    },
    async (params) => {
      const { id, labels, ...fields } = params;
      try {
        const updated = await invariantService.updateInvariant(id, fields, labels, mcpAuth);
        return {
          content: [{ type: "text", text: JSON.stringify(updated, null, 2) }],
        };
      } catch (e: any) {
        return {
          content: [{ type: "text", text: sanitizeMcpError(e) }],
          isError: true,
        };
      }
    },
  );

  // --- Tool: create_protocol_entry ---
  server.tool(
    "create_protocol_entry",
    "Log a verification result for an invariant. Notes/summary are required for 'failed' and 'not-testable'.",
    {
      invariantId: z.string().describe("ID of the invariant being verified"),
      result: z.enum(["passed", "failed", "not-testable"]),
      notes: z.string().optional().describe("Observation (legacy, maps to summary)"),
      summary: z.string().optional().describe("Markdown summary of verification"),
      agent: z.string().optional().describe("Name/ID of the verifying agent"),
      sessionId: z.string().optional().describe("Session ID for grouping"),
      release: z.string().optional().describe("Release/version being tested"),
      context: z.record(z.string()).optional().describe("Key-value context (URL, browser, etc.)"),
      attachments: z
        .array(
          z.object({
            url: z.string(),
            type: z.enum(["image", "video", "log", "other"]),
            name: z.string().optional(),
            sizeBytes: z.number().optional(),
          }),
        )
        .optional(),
      labels: z.record(z.string()).optional().describe("Custom labels"),
    },
    async (params) => {
      const summary = params.summary ?? params.notes ?? null;
      if ((params.result === "failed" || params.result === "not-testable") && !summary?.trim()) {
        return {
          content: [
            {
              type: "text",
              text: "notes/summary is required when result is 'failed' or 'not-testable'",
            },
          ],
          isError: true,
        };
      }

      try {
        const record = await protocolService.createProtocolEntry(params, mcpAuth);
        return {
          content: [{ type: "text", text: JSON.stringify(record, null, 2) }],
        };
      } catch (e: any) {
        return {
          content: [{ type: "text", text: sanitizeMcpError(e) }],
          isError: true,
        };
      }
    },
  );

  // --- Tool: get_protocol_entry ---
  server.tool(
    "get_protocol_entry",
    "Get a single protocol entry by ID.",
    {
      id: z.string().describe("Protocol entry ID"),
    },
    async (params) => {
      try {
        const entry = await protocolService.getProtocolEntry(params.id);
        if (!entry) {
          return { content: [{ type: "text", text: "Protocol entry not found" }], isError: true };
        }
        return {
          content: [{ type: "text", text: JSON.stringify(entry, null, 2) }],
        };
      } catch (e: any) {
        return {
          content: [{ type: "text", text: sanitizeMcpError(e) }],
          isError: true,
        };
      }
    },
  );

  // --- Tool: list_protocol_entries ---
  server.tool(
    "list_protocol_entries",
    "List protocol entries with optional filters.",
    {
      invariantId: z.string().optional().describe("Filter by invariant ID"),
      result: z.enum(["passed", "failed", "not-testable"]).optional(),
      sessionId: z.string().optional(),
      limit: z.number().int().min(1).max(200).optional(),
      offset: z.number().int().min(0).optional(),
    },
    async (params) => {
      const limit = Math.min(params.limit ?? 50, 200);
      const offset = params.offset ?? 0;

      const labelFilters: Array<{ key: string; value: string }> = [];
      if (params.sessionId) {
        labelFilters.push({ key: "session", value: params.sessionId });
      }

      try {
        const { data } = await protocolService.listProtocolEntries(
          {
            invariantId: params.invariantId,
            result: params.result,
            labelFilters,
          },
          limit,
          offset,
        );

        return {
          content: [{ type: "text", text: JSON.stringify({ data, limit, offset }, null, 2) }],
        };
      } catch (e: any) {
        return {
          content: [{ type: "text", text: sanitizeMcpError(e) }],
          isError: true,
        };
      }
    },
  );

  return server;
}

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { invariantService } from "../services/invariant.service.js";
import { protocolService } from "../services/protocol.service.js";
import { loadPromptFile } from "../utils.js";
import { invariantFields, updateInvariantSchema } from "../schemas/invariant.js";
import { PROMPT_CATALOG } from "../prompts/catalog.js";
import { Attachment } from "../openapi/registry.js";
import { isSummaryMissing } from "../schemas/protocol.js";

const REFERENCE_URL_HINT = "http(s) URL to the source requirement (Jira, Git, Confluence)";

// MCP takes the invariant fields from schemas/invariant.ts and only adds the descriptions
// agents see in tools/list (PR-124, Vorschlag 5).
const createInvariantShape = {
  ...invariantFields,
  title: invariantFields.title.describe("Short title for the invariant"),
  statement: invariantFields.statement.describe("The invariant statement — one sentence, timeless"),
  assertion: invariantFields.assertion.describe(
    "What exactly counts as fulfilled — machine-readable",
  ),
  failureIndicator: invariantFields.failureIndicator.describe(
    "Symptoms when the invariant is violated",
  ),
  referenceUrl: invariantFields.referenceUrl.describe(REFERENCE_URL_HINT),
  precondition: invariantFields.precondition.describe("System state required for verification"),
  verificationHint: invariantFields.verificationHint.describe("Possible path to verify"),
  labels: invariantFields.labels.describe("Key-value labels for categorization"),
};

const updateInvariantShape = {
  ...updateInvariantSchema.shape,
  // F-API-164 — editable like every other field (mcp.md § Tools Nr. 4).
  referenceUrl: invariantFields.referenceUrl.describe(REFERENCE_URL_HINT).optional(),
  labels: invariantFields.labels.describe("Key-value labels (replaces all existing labels)"),
};

export function createMcpServer(tokenId?: string): McpServer {
  const server = new McpServer({
    name: "thentest",
    version: "0.1.0",
  });

  // Preserve the acting token's identity so createdBy resolves to the real token
  // ("Agent with …") instead of a generic placeholder (F-API-122). Falls back to
  // the generic identity only when no token id was provided.
  const mcpAuth = {
    userId: tokenId ? `token:${tokenId}` : "mcp-agent",
    type: "mcp",
    source: "ai",
  } as const;

  function sanitizeMcpError(e: any): string {
    if (e.statusCode && e.statusCode < 500) {
      return e.message;
    }
    console.error("[mcp error]", e);
    return "An internal tool execution error occurred";
  }

  type ToolResult = { content: Array<{ type: "text"; text: string }>; isError?: boolean };
  const textResult = (text: string): ToolResult => ({ content: [{ type: "text", text }] });
  const jsonResult = (value: unknown): ToolResult => textResult(JSON.stringify(value, null, 2));
  const errorResult = (text: string): ToolResult => ({ ...textResult(text), isError: true });

  /** Runs a tool body; any thrown error becomes a sanitized tool error (PR-124). */
  async function runTool(fn: () => Promise<ToolResult>): Promise<ToolResult> {
    try {
      return await fn();
    } catch (e: unknown) {
      return errorResult(sanitizeMcpError(e));
    }
  }

  // --- Tool: create_invariant ---
  server.tool(
    "create_invariant",
    "Create a new invariant. Returns the created invariant with generated ID and status 'pending'.",
    createInvariantShape,
    async (params) => {
      const { labels, ...fields } = params;
      return runTool(async () =>
        jsonResult(await invariantService.createInvariant(fields, labels, mcpAuth)),
      );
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
      labels: z
        .record(z.string(), z.string())
        .optional()
        .describe("Filter by labels (all must match)"),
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

      return runTool(async () => {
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
        return jsonResult({ data, limit, offset });
      });
    },
  );

  // --- Tool: get_invariant ---
  server.tool(
    "get_invariant",
    "Get a single invariant by ID.",
    {
      id: z.string().describe("Invariant ID (UUID, as returned by list_invariants)"),
    },
    async (params) => {
      return runTool(async () => {
        const result = await invariantService.getInvariant(params.id);
        return result ? jsonResult(result) : errorResult("Not found");
      });
    },
  );

  // --- Tool: update_invariant ---
  server.tool(
    "update_invariant",
    "Update fields of an invariant (partial update). Cannot update archived invariants.",
    {
      id: z.string().describe("Invariant ID"),
      // min(1) via the shared fields, so required fields can't be blanked via MCP
      // (AI-edit guardrail, F-API-117).
      ...updateInvariantShape,
      // Accepted here only so it reaches the handler and can be explicitly rejected
      // (INV-MCP-004, F-API-149) — status transitions require a human session (D3).
      // Without this in the schema, an agent-supplied status would be silently
      // stripped by MCP param validation and the update would proceed as if the
      // field had never been sent, with no error telling the agent why.
      status: z
        .any()
        .optional()
        .describe("Not settable via MCP — status transitions require a human session"),
    },
    async (params) => {
      const { id, labels, status, ...fields } = params;
      if (status !== undefined) {
        return errorResult(
          "Status transitions require a human session in the ThenTest UI and cannot be performed via MCP.",
        );
      }
      return runTool(async () =>
        jsonResult(await invariantService.updateInvariant(id, fields, labels, mcpAuth)),
      );
    },
  );

  // --- Tool: create_protocol_entry ---
  server.tool(
    "create_protocol_entry",
    "Log a verification result for an invariant. Notes/summary are required for 'failed' and 'not-testable'.",
    {
      invariantId: z.string().describe("ID of the invariant being verified"),
      result: z.enum(["passed", "failed", "not-testable"]),
      notes: z
        .string()
        .optional()
        .describe(
          "Observation (legacy, maps to summary). For failed/not-testable results, this MUST describe expectation, reality, execution path, and diagnostic logs (refer to 'reporting_instructions' prompt for the exact template).",
        ),
      summary: z
        .string()
        .optional()
        .describe(
          "Markdown summary of verification. For failed/not-testable results, this MUST describe expectation, reality, execution path, and diagnostic logs (refer to 'reporting_instructions' prompt for the exact template).",
        ),
      agent: z.string().optional().describe("Name/ID of the verifying agent"),
      sessionId: z.string().optional().describe("Session ID for grouping"),
      release: z.string().optional().describe("Release/version being tested"),
      context: z
        .record(z.string(), z.string())
        .optional()
        .describe("Key-value context (URL, browser, etc.)"),
      attachments: z.array(Attachment).optional(),
      labels: z.record(z.string(), z.string()).optional().describe("Custom labels"),
    },
    async (params) => {
      if (isSummaryMissing(params)) {
        return errorResult("notes/summary is required when result is 'failed' or 'not-testable'");
      }
      return runTool(async () =>
        jsonResult(await protocolService.createProtocolEntry(params, mcpAuth)),
      );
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
      return runTool(async () => {
        const entry = await protocolService.getProtocolEntry(params.id);
        return entry ? jsonResult(entry) : errorResult("Protocol entry not found");
      });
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

      return runTool(async () => {
        const { data } = await protocolService.listProtocolEntries(
          {
            invariantId: params.invariantId,
            result: params.result,
            sessionId: params.sessionId,
          },
          limit,
          offset,
        );
        return jsonResult({ data, limit, offset });
      });
    },
  );

  // --- Prompts (one catalog for MCP and REST, PR-124) ---
  for (const prompt of PROMPT_CATALOG) {
    server.prompt(prompt.name, prompt.title, {}, () => {
      try {
        const text = loadPromptFile(prompt.file);
        return {
          description: prompt.description,
          messages: [{ role: "user", content: { type: "text", text } }],
        };
      } catch {
        return {
          description: prompt.fallbackDescription,
          messages: [{ role: "user", content: { type: "text", text: prompt.fallback } }],
        };
      }
    });
  }

  return server;
}

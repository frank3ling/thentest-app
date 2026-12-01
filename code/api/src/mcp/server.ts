import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { invariantService } from "../services/invariant.service.js";
import { protocolService } from "../services/protocol.service.js";

function loadPromptFile(filename: string): string {
  // Try prod path first (relative to project root in container)
  let filePath = path.resolve(process.cwd(), "prompts", filename);
  if (!fs.existsSync(filePath)) {
    // Try dev path (two levels up from api root)
    filePath = path.resolve(process.cwd(), "..", "..", "prompts", filename);
  }
  if (!fs.existsSync(filePath)) {
    throw new Error(`Prompt file ${filename} not found at any resolved path`);
  }
  return fs.readFileSync(filePath, "utf-8");
}

// Shared by create_invariant and update_invariant so the two cannot drift (F-API-164).
const referenceUrlSchema = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), {
    message: "referenceUrl must be an http(s) URL",
  })
  .describe("http(s) URL to the source requirement (Jira, Git, Confluence)");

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

  // --- Tool: create_invariant ---
  server.tool(
    "create_invariant",
    "Create a new invariant. Returns the created invariant with generated ID and status 'pending'.",
    {
      title: z.string().min(1).describe("Short title for the invariant"),
      statement: z.string().min(1).describe("The invariant statement — one sentence, timeless"),
      severity: z.enum(["critical", "high", "medium", "low"]),
      assertion: z.string().min(1).describe("What exactly counts as fulfilled — machine-readable"),
      failureIndicator: z.string().min(1).describe("Symptoms when the invariant is violated"),
      referenceUrl: referenceUrlSchema,
      precondition: z.string().optional().describe("System state required for verification"),
      verificationHint: z.string().optional().describe("Possible path to verify"),
      labels: z
        .record(z.string(), z.string())
        .optional()
        .describe("Key-value labels for categorization"),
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
      id: z.string().describe("Invariant ID (UUID, as returned by list_invariants)"),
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
      // min(1) mirrors the REST update schema so required fields can't be blanked
      // via MCP (AI-edit guardrail, F-API-117).
      id: z.string().describe("Invariant ID"),
      title: z.string().min(1).optional(),
      statement: z.string().min(1).optional(),
      severity: z.enum(["critical", "high", "medium", "low"]).optional(),
      assertion: z.string().min(1).optional(),
      failureIndicator: z.string().min(1).optional(),
      precondition: z.string().optional(),
      verificationHint: z.string().optional(),
      // F-API-164 — editable like every other field (mcp.md § Tools Nr. 4).
      referenceUrl: referenceUrlSchema.optional(),
      labels: z
        .record(z.string(), z.string())
        .optional()
        .describe("Key-value labels (replaces all existing labels)"),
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
        return {
          content: [
            {
              type: "text",
              text: "Status transitions require a human session in the ThenTest UI and cannot be performed via MCP.",
            },
          ],
          isError: true,
        };
      }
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
      labels: z.record(z.string(), z.string()).optional().describe("Custom labels"),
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

  // --- Prompts ---
  server.prompt(
    "reporting_instructions",
    "Get system instructions for how an AI agent must format protocol entries (test results) when using ThenTest.",
    {},
    () => {
      try {
        const text = loadPromptFile("PROTOCOL_REPORTING.md");
        return {
          description: "Instructions on how to structure a protocol entry summary",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text,
              },
            },
          ],
        };
      } catch {
        return {
          description: "Instructions on how to structure a protocol entry summary (fallback)",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: "Format failed/not-testable summaries with sections: Expectation, Reality, Execution Path, Diagnostic Data.",
              },
            },
          ],
        };
      }
    },
  );

  server.prompt(
    "migrate_testcases",
    "Get system instructions on how to translate legacy test cases (Excel, test management, code) into ThenTest invariants.",
    {},
    () => {
      try {
        const text = loadPromptFile("MIGRATION.md");
        return {
          description: "Instructions on how to migrate legacy test suites to timeless invariants",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text,
              },
            },
          ],
        };
      } catch {
        return {
          description:
            "Instructions on how to migrate legacy test suites to timeless invariants (fallback)",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: "Analyze legacy tests, extract timeless invariants (what always holds true), and return them as a JSON array.",
              },
            },
          ],
        };
      }
    },
  );

  server.prompt(
    "draft_invariants",
    "Get system instructions on how to draft invariants from user stories and requirements.",
    {},
    () => {
      try {
        const text = loadPromptFile("STORY_REVIEW.md");
        return {
          description: "Instructions on how to review requirements and draft invariants",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text,
              },
            },
          ],
        };
      } catch {
        return {
          description: "Instructions on how to review requirements and draft invariants (fallback)",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: "Read user story/criteria, identify core safety properties, and return drafted invariants in JSON format.",
              },
            },
          ],
        };
      }
    },
  );

  server.prompt(
    "analyze_failures",
    "Get system instructions for how an AI agent must diagnose and root-cause invariant failures.",
    {},
    () => {
      try {
        const text = loadPromptFile("FAILURE_ANALYSIS.md");
        return {
          description: "Instructions on diagnosing violated invariants",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text,
              },
            },
          ],
        };
      } catch {
        return {
          description: "Instructions on diagnosing violated invariants (fallback)",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: "Systematically isolate context, gather logs/evidence, query db, formulate hypotheses, and write RCA summary.",
              },
            },
          ],
        };
      }
    },
  );

  server.prompt(
    "explain_invariant",
    "Get system instructions for explaining invariants to humans or other agents.",
    {},
    () => {
      try {
        const text = loadPromptFile("INVARIANT_EXPLANATION.md");
        return {
          description:
            "Instructions on explaining the business and technical logic of an invariant",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text,
              },
            },
          ],
        };
      } catch {
        return {
          description: "Instructions on explaining invariants (fallback)",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: "Break down the business meaning, technical assertion, verification strategy, and failure implications of the invariant.",
              },
            },
          ],
        };
      }
    },
  );

  return server;
}

import { Hono } from "hono";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { registry, ErrorResponse, bearerAuth, cookieAuth } from "../openapi/registry.js";

const app = new Hono();

const PROMPT_MAPPING: Record<string, string> = {
  reporting_instructions: "PROTOCOL_REPORTING.md",
  migrate_testcases: "MIGRATION.md",
  draft_invariants: "STORY_REVIEW.md",
  analyze_failures: "FAILURE_ANALYSIS.md",
  explain_invariant: "INVARIANT_EXPLANATION.md",
};

function loadPromptFile(filename: string): string {
  // Try prod path first (relative to project root in container)
  let filePath = path.resolve(process.cwd(), "prompts", filename);
  if (!fs.existsSync(filePath)) {
    // Try dev path (two levels up from api root)
    filePath = path.resolve(process.cwd(), "..", "..", "prompts", filename);
  }
  if (!fs.existsSync(filePath)) {
    throw new Error(`Prompt file ${filename} not found`);
  }
  return fs.readFileSync(filePath, "utf-8");
}

app.get("/:name", async (c) => {
  const name = c.req.param("name");

  // Object.hasOwn guards against inherited keys like "constructor" resolving to a
  // function instead of a filename (prototype pollution → crash / info leak, F-API-112).
  if (!Object.hasOwn(PROMPT_MAPPING, name)) {
    return c.json({ error: `Unknown prompt: ${name}` }, 404);
  }
  const filename = PROMPT_MAPPING[name];

  try {
    const content = loadPromptFile(filename);
    return c.json({ name, content });
  } catch (err) {
    // Never leak the underlying error message (file paths / internals) to the client.
    // `name` is passed as a separate arg, not interpolated, so Semgrep's
    // unsafe-formatstring rule doesn't flag it — it's already whitelist-checked
    // above (Object.hasOwn against PROMPT_MAPPING) by the time we get here anyway.
    console.error("[prompts] Failed to load prompt:", name, err);
    return c.json({ error: `Failed to load prompt: ${name}` }, 404);
  }
});

// --- OpenAPI registration (F-API-121) ---

registry.registerPath({
  method: "get",
  path: "/api/v1/prompts/{name}",
  summary: "Fetch a named prompt template",
  description:
    "Returns the markdown body of a predefined prompt template used by MCP clients.",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: { params: z.object({ name: z.string() }) },
  responses: {
    200: {
      description: "Prompt content",
      content: {
        "application/json": {
          schema: z.object({ name: z.string(), content: z.string() }),
        },
      },
    },
    404: {
      description: "Unknown prompt",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

export default app;

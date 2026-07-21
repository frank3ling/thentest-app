import { Hono } from "hono";
import fs from "node:fs";
import path from "node:path";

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
    console.error(`[prompts] Failed to load prompt ${name}:`, err);
    return c.json({ error: `Failed to load prompt: ${name}` }, 404);
  }
});

export default app;

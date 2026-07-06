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
  const filename = PROMPT_MAPPING[name];

  if (!filename) {
    return c.json({ error: `Unknown prompt: ${name}` }, 404);
  }

  try {
    const content = loadPromptFile(filename);
    return c.json({ name, content });
  } catch (err: any) {
    console.error(`[prompts] Failed to load prompt ${name}:`, err);
    return c.json({ error: `Failed to load prompt: ${err.message}` }, 404);
  }
});

export default app;

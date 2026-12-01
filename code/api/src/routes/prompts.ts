import { Hono } from "hono";
import { z } from "zod";
import { registry, ErrorResponse, bearerAuth, cookieAuth } from "../openapi/registry.js";
import { loadPromptFile } from "../utils.js";
import { findPrompt } from "../prompts/catalog.js";

const app = new Hono();

app.get("/:name", async (c) => {
  const name = c.req.param("name");

  // Exact-name lookup in the shared catalog; inherited keys like "constructor" never
  // resolve to a filename (prototype pollution → crash / info leak, F-API-112).
  const prompt = findPrompt(name);
  if (!prompt) {
    return c.json({ error: `Unknown prompt: ${name}` }, 404);
  }
  const filename = prompt.file;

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
  description: "Returns the markdown body of a predefined prompt template used by MCP clients.",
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

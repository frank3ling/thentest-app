import { describe, it, expect, vi, beforeAll } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { PROMPT_CATALOG, findPrompt } from "./catalog.js";
import { createMcpServer } from "../mcp/server.js";

/**
 * PR-124, Vorschlag 1 — one prompt catalog for REST (GET /api/v1/prompts/:name) and MCP.
 * The expected values below are the ones the five hand-written server.prompt blocks
 * returned before the refactoring; they pin the behavior so nothing visible changes.
 */
const EXPECTED = [
  {
    name: "reporting_instructions",
    file: "PROTOCOL_REPORTING.md",
    title:
      "Get system instructions for how an AI agent must format protocol entries (test results) when using ThenTest.",
    description: "Instructions on how to structure a protocol entry summary",
    fallbackDescription: "Instructions on how to structure a protocol entry summary (fallback)",
    fallback:
      "Format failed/not-testable summaries with sections: Expectation, Reality, Execution Path, Diagnostic Data.",
  },
  {
    name: "migrate_testcases",
    file: "MIGRATION.md",
    title:
      "Get system instructions on how to translate legacy test cases (Excel, test management, code) into ThenTest invariants.",
    description: "Instructions on how to migrate legacy test suites to timeless invariants",
    fallbackDescription:
      "Instructions on how to migrate legacy test suites to timeless invariants (fallback)",
    fallback:
      "Analyze legacy tests, extract timeless invariants (what always holds true), and return them as a JSON array.",
  },
  {
    name: "draft_invariants",
    file: "STORY_REVIEW.md",
    title: "Get system instructions on how to draft invariants from user stories and requirements.",
    description: "Instructions on how to review requirements and draft invariants",
    fallbackDescription:
      "Instructions on how to review requirements and draft invariants (fallback)",
    fallback:
      "Read user story/criteria, identify core safety properties, and return drafted invariants in JSON format.",
  },
  {
    name: "analyze_failures",
    file: "FAILURE_ANALYSIS.md",
    title:
      "Get system instructions for how an AI agent must diagnose and root-cause invariant failures.",
    description: "Instructions on diagnosing violated invariants",
    fallbackDescription: "Instructions on diagnosing violated invariants (fallback)",
    fallback:
      "Systematically isolate context, gather logs/evidence, query db, formulate hypotheses, and write RCA summary.",
  },
  {
    name: "explain_invariant",
    file: "INVARIANT_EXPLANATION.md",
    title: "Get system instructions for explaining invariants to humans or other agents.",
    description: "Instructions on explaining the business and technical logic of an invariant",
    fallbackDescription: "Instructions on explaining invariants (fallback)",
    fallback:
      "Break down the business meaning, technical assertion, verification strategy, and failure implications of the invariant.",
  },
];

describe("prompt catalog (PR-124)", () => {
  it("lists exactly the five prompts with their files and texts", () => {
    expect(PROMPT_CATALOG).toEqual(EXPECTED);
  });

  it("finds own entries only, not inherited keys (F-API-112)", () => {
    expect(findPrompt("migrate_testcases")?.file).toBe("MIGRATION.md");
    expect(findPrompt("constructor")).toBeUndefined();
    expect(findPrompt("toString")).toBeUndefined();
  });
});

describe("MCP prompts served from the catalog (behavior unchanged)", () => {
  let client: Client;

  beforeAll(async () => {
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await createMcpServer().connect(st);
    client = new Client({ name: "catalog-test", version: "1.0.0" }, { capabilities: {} });
    await client.connect(ct);
  });

  it("lists every prompt with its title as description", async () => {
    const { prompts } = await client.listPrompts();
    for (const e of EXPECTED) {
      expect(prompts.find((p) => p.name === e.name)?.description).toBe(e.title);
    }
  });

  it("returns the file content with the regular description", async () => {
    // File content is mocked so the test does not depend on where the prompts/ folder
    // sits relative to the working directory (Stryker runs from a sandbox copy).
    const fs = await import("node:fs");
    const mod = fs.default || fs;
    const exists = vi.spyOn(mod, "existsSync").mockReturnValue(true);
    const read = vi
      .spyOn(mod, "readFileSync")
      .mockImplementation(((p: string) => `content of ${String(p).split("/").pop()}`) as never);
    try {
      for (const e of EXPECTED) {
        const res = await client.getPrompt({ name: e.name, arguments: {} });
        expect(res.description).toBe(e.description);
        expect(res.messages[0].role).toBe("user");
        expect((res.messages[0].content as { text: string }).text).toBe(`content of ${e.file}`);
      }
    } finally {
      exists.mockRestore();
      read.mockRestore();
    }
  });

  it("falls back to the built-in text when the file is missing", async () => {
    const fs = await import("node:fs");
    const spy = vi.spyOn(fs.default || fs, "existsSync").mockReturnValue(false);
    try {
      for (const e of EXPECTED) {
        const res = await client.getPrompt({ name: e.name, arguments: {} });
        expect(res.description).toBe(e.fallbackDescription);
        expect((res.messages[0].content as { text: string }).text).toBe(e.fallback);
      }
    } finally {
      spy.mockRestore();
    }
  });
});

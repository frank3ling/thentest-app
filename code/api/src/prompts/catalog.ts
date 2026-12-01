/**
 * The prompt templates ThenTest serves over MCP (`prompts/get`) and REST
 * (`GET /api/v1/prompts/:name`, INV-MCP-006). One list for both, so name, file and
 * fallback cannot drift apart (PR-124). Files live in the repo's `prompts/` folder
 * and are read by `loadPromptFile`; `fallback` is what MCP returns if the file is missing.
 */
export interface PromptEntry {
  name: string;
  file: string;
  /** Shown in `prompts/list`. */
  title: string;
  /** Returned by `prompts/get` with the file content. */
  description: string;
  /** Returned by `prompts/get` with the built-in fallback text. */
  fallbackDescription: string;
  fallback: string;
}

export const PROMPT_CATALOG: readonly PromptEntry[] = [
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

/** Exact-name lookup; inherited keys like "constructor" never match (F-API-112). */
export function findPrompt(name: string): PromptEntry | undefined {
  return PROMPT_CATALOG.find((p) => p.name === name);
}

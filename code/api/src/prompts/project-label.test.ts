import { describe, it, expect } from "vitest";
import { loadPromptFile } from "../utils.js";

/**
 * mcp.md § Label for the system an invariant belongs to — the drafting prompts name the label key
 * `project` in their output format, so agents use the same key. Reads the real prompt files
 * (catalog.test.ts mocks file content on purpose).
 */
describe("drafting prompts recommend the label key project", () => {
  for (const file of ["STORY_REVIEW.md", "MIGRATION.md"]) {
    it(`${file} lists "project" among the labels`, () => {
      expect(loadPromptFile(file)).toMatch(/"project":\s*"[^"]+"/);
    });
  }
});

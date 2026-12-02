import { describe, it, expect } from "vitest";
import { loadPromptFile } from "../utils.js";

/**
 * PR-126 — the shipped reporting prompt says what an exploratory session reports.
 * Reads the real prompts/PROTOCOL_REPORTING.md (catalog.test.ts mocks file content on purpose),
 * so this file is excluded from Stryker runs in vitest.stryker.config.ts.
 */
describe("PROTOCOL_REPORTING.md — exploratory sessions (PR-126)", () => {
  const prompt = loadPromptFile("PROTOCOL_REPORTING.md");

  it("has a section for exploratory sessions", () => {
    expect(prompt).toMatch(/^### \d+\. Exploratory Sessions$/m);
  });

  it("requires a summary naming the covered paths for an exploratory passed", () => {
    const section = prompt.split(/^### \d+\. Exploratory Sessions$/m)[1] ?? "";
    expect(section).toMatch(/`passed`[^\n]*\*\*mandatory\*\*/);
    expect(section).toMatch(/paths you (actually )?covered/i);
  });

  it("reports not-testable when the session found no path to the invariant", () => {
    const section = prompt.split(/^### \d+\. Exploratory Sessions$/m)[1] ?? "";
    expect(section).toMatch(/no path[^\n]*`not-testable`/i);
  });

  it("no longer calls the passed summary optional without exception", () => {
    expect(prompt).toMatch(/summary` is optional, except after an exploratory session/);
  });

  it("recommends the method=exploratory label", () => {
    expect(prompt).toMatch(/`method`:[^\n]*`exploratory`/);
  });
});

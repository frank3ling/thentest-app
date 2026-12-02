import { describe, it, expect, beforeAll } from "vitest";
import { loadPromptFile } from "../utils.js";

/**
 * PR-126 — the shipped reporting prompt says what an exploratory session reports.
 * Reads the real prompts/PROTOCOL_REPORTING.md (catalog.test.ts mocks file content on purpose),
 * so this file is excluded from Stryker runs in vitest.stryker.config.ts.
 */
describe("PROTOCOL_REPORTING.md — exploratory sessions (PR-126)", () => {
  let prompt = "";

  beforeAll(() => {
    prompt = loadPromptFile("PROTOCOL_REPORTING.md");
  });

  /** Text from the heading matching `heading` up to the next level-2 or level-3 heading. */
  const section = (heading: RegExp): string => {
    const match = heading.exec(prompt);
    if (!match) return "";
    const rest = prompt.slice(match.index + match[0].length);
    const end = rest.search(/^#{2,3} /m);
    return end < 0 ? rest : rest.slice(0, end);
  };
  const exploratory = () => section(/^### \d+\. Exploratory Sessions$/m);

  it("has a section for exploratory sessions", () => {
    expect(exploratory()).not.toBe("");
  });

  it("requires a summary naming the covered paths for an exploratory passed", () => {
    expect(exploratory()).toMatch(/`passed`[^\n]*\*\*mandatory\*\*/);
    expect(exploratory()).toMatch(/paths you (actually )?covered/i);
  });

  it("reports not-testable when the session found no path to the invariant", () => {
    expect(exploratory()).toMatch(/no path[^\n]*`not-testable`/i);
  });

  it("limits an exploratory session to the named system, test data and given credentials (PR-126)", () => {
    const text = exploratory();
    expect(text).toMatch(/only the system and environment/i);
    expect(text).toMatch(/test data you created/i);
    expect(text).toMatch(/credentials you were given/i);
    expect(text).toMatch(/production[^\n]*ask/i);
  });

  it("names the exploratory exception in the passed results section", () => {
    const passed = section(/^### \d+\. Passed Results$/m);
    expect(passed).toMatch(/optional/i);
    expect(passed).toMatch(/exploratory/i);
  });

  it("recommends method=exploratory under the recommended labels", () => {
    const labels = section(/^## Recommended Labels$/m);
    expect(labels).toMatch(/^-\s+`method`:[^\n]*`method=exploratory`/m);
    expect(exploratory()).toContain("`method=exploratory`");
  });
});

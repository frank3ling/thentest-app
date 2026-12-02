import { describe, it, expect, beforeAll } from "vitest";
import { loadPromptFile } from "../utils.js";

/**
 * PR-126 and PR-128 — what the shipped reporting prompt says about exploratory sessions and about
 * credentials and personal data. Reads the real prompts/PROTOCOL_REPORTING.md (catalog.test.ts
 * mocks file content on purpose), so this file is excluded from Stryker runs in
 * vitest.stryker.config.ts.
 */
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

describe("PROTOCOL_REPORTING.md — exploratory sessions (PR-126)", () => {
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

describe("PROTOCOL_REPORTING.md — credentials and personal data (PR-128)", () => {
  const data = () => section(/^### \d+\. Credentials and Personal Data$/m);

  it("forbids credentials and personal data in summary, labels and attachments", () => {
    const text = data();
    expect(text).toMatch(/`summary`[^\n]*labels[^\n]*attachments/i);
    for (const term of [
      /passwords/i,
      /tokens/i,
      /cookies/i,
      /authentication session IDs/i,
      /API keys/i,
    ]) {
      expect(text).toMatch(term);
    }
    expect(text).toMatch(/personal data of real users or customers/i);
    expect(text).toMatch(/cannot be (deleted|removed)/i);
  });

  it("covers agent, sessionId, release and context as labels", () => {
    expect(data()).toMatch(/`agent`, `sessionId`, `release` and `context` are stored as labels/);
  });

  it("keeps the grouping label session apart from authentication session IDs", () => {
    expect(data()).toMatch(/grouping label `session`[^.]*separate/i);
  });

  it("forbids tokens and signatures in attachment URLs", () => {
    expect(data()).toMatch(/token or signature/i);
  });

  it("allows only name and email of a test account, never its credentials", () => {
    expect(data()).toMatch(/name or email of a test account you created[^.]*fine/i);
    expect(data()).toMatch(/its password, tokens and cookies are not/i);
  });

  it("asks to redact credentials of any account in diagnostic data with [REDACTED]", () => {
    for (const heading of [/^#### 4\. Diagnostic Data$/m, /^#### 2\. Context & Diagnostics$/m]) {
      const text = section(heading);
      expect(text).toContain("[REDACTED]");
      expect(text).toMatch(/credentials of any account/i);
    }
  });
});

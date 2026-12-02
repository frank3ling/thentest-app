import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { extractBlock, topLevelKeys } from "./_helpers.js";

/**
 * INV-TEST-006 (teststrategie.md) — `source` ("human"/"ai") is derived only from the
 * auth mechanism (session cookie → "human", system token → "ai"), never from
 * client-controlled input.
 *
 * Runtime behavior is already covered by integration tests in routes/source-marking.test.ts
 * ("ignores a client source override", "marks token-created invariants as ai regardless
 * of the request body"). This blueprint test guards the structural side: neither the
 * POST body schema nor the service input type may ever accept a `source` field —
 * otherwise a future refactor could reopen the client override without an existing
 * integration test necessarily catching it (e.g. if a new body path is added at the
 * same time that the old tests do not cover).
 */

const API_ROOT = path.resolve(import.meta.dirname, "..", "..");

describe("Blueprint: source only from the auth context, never from client input (INV-TEST-006)", () => {
  it("POST body schema (invariantFields, schemas/invariant.ts) has no source field", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/schemas/invariant.ts"),
      /export const invariantFields = \{/,
    );
    expect(topLevelKeys(block)).not.toContain("source");
    const routes = fs.readFileSync(path.join(API_ROOT, "src/routes/invariants.ts"), "utf-8");
    expect(routes).toMatch(/createInvariantSchema\.safeParse/);
  });

  it("CreateInvariantInput interface (invariant.service.ts) has no source field", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/services/invariant.service.ts"),
      /export interface CreateInvariantInput \{/,
    );
    expect(topLevelKeys(block)).not.toContain("source");
  });

  it("auth.middleware.ts hard-codes source per auth mechanism (human for session, ai for system token)", () => {
    const content = fs.readFileSync(
      path.join(API_ROOT, "src/middleware/auth.middleware.ts"),
      "utf-8",
    );
    // Both assignments must be string literals — no variable that could depend on
    // request headers/body.
    expect(content).toMatch(/source:\s*"human"/);
    expect(content).toMatch(/source:\s*"ai"/);
  });

  it("createInvariant takes source from auth, not from fields (invariant.service.ts)", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/services/invariant.service.ts"),
      /async createInvariant\(/,
    );
    expect(block).toMatch(/source:\s*auth\.source/);
    expect(block).not.toMatch(/source:\s*fields\.source/);
  });
});

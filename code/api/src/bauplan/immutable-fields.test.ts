import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { extractBlock, topLevelKeys } from "./_helpers.js";

/**
 * INV-TEST-005 (teststrategie.md) — immutable fields (id, createdAt, createdBy, source)
 * appear in no update payload type, neither in the REST nor in the MCP Zod schema.
 *
 * Static source check instead of runtime introspection: the schemas are not exported
 * (on purpose — no export just for tests), so the field-name block is extracted
 * directly from the source. For MCP tools "id" is the identifier parameter (no
 * body/path split as in REST) and is therefore allowed there — but not in REST,
 * where the body schema is strictly separate from the path parameter.
 */

const API_ROOT = path.resolve(import.meta.dirname, "..", "..");

const IMMUTABLE = ["id", "createdAt", "createdBy", "source"];

describe("Blueprint: immutable fields not in the update payload (INV-TEST-005)", () => {
  // PR-124: the fields are defined once as the literal invariantFields in schemas/invariant.ts;
  // REST update, OpenAPI and MCP derive from it.
  it("invariantFields (schemas/invariant.ts) contains none of the 4 immutable fields", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/schemas/invariant.ts"),
      /export const invariantFields = \{/,
    );
    const keys = topLevelKeys(block);
    const leaked = IMMUTABLE.filter((f) => keys.includes(f));
    expect(leaked, `invariantFields contains immutable field(s): ${leaked.join(", ")}`).toEqual([]);
  });

  it("REST update schema is derived only from invariantFields", () => {
    const schemas = fs.readFileSync(path.join(API_ROOT, "src/schemas/invariant.ts"), "utf-8");
    expect(schemas).toMatch(/createInvariantSchema = z\.object\(invariantFields\)/);
    expect(schemas).toMatch(/updateInvariantSchema = createInvariantSchema\.partial\(\)/);
    const routes = fs.readFileSync(path.join(API_ROOT, "src/routes/invariants.ts"), "utf-8");
    expect(routes).toMatch(/updateInvariantSchema\.safeParse/);
    expect(routes).not.toMatch(/z\.object\(\{\s*title:/);
  });

  it("MCP update_invariant tool schema (mcp/server.ts) contains none of createdAt/createdBy/source", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/mcp/server.ts"),
      /"update_invariant",[\s\S]*?\{/,
    );
    const keys = topLevelKeys(block);
    const checked = IMMUTABLE.filter((f) => f !== "id"); // id is the MCP identifier parameter
    const leaked = checked.filter((f) => keys.includes(f));
    expect(
      leaked,
      `update_invariant schema contains immutable field(s): ${leaked.join(", ")}`,
    ).toEqual([]);
    // PR-124: the fields come from schemas/invariant.ts; its own keys are only id
    // (identifier) and status (explicitly rejected, F-API-149).
    expect(block).toMatch(/\.\.\.updateInvariantShape/);
    expect(keys.sort()).toEqual(["id", "status"]);
  });
});

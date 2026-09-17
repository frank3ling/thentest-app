import { describe, expect, it } from "vitest";
import path from "node:path";
import { extractBlock, topLevelKeys } from "./_helpers.js";

/**
 * INV-TEST-005 (teststrategie.md) — Immutable Felder (id, createdAt, createdBy, source)
 * erscheinen in keinem Update-Payload-Typ, weder REST- noch MCP-Zod-Schema.
 *
 * Statische Quelltext-Prüfung statt Laufzeit-Introspektion: die Schemas sind nicht
 * exportiert (bewusst — kein Export nur für Tests), also wird der Feldnamen-Block
 * direkt aus dem Quelltext extrahiert. "id" ist bei MCP-Tools der Identifier-Parameter
 * (kein Body/Path-Trennung wie bei REST) und daher dort erlaubt — nicht aber bei REST,
 * wo die Body-Schema strikt vom Pfadparameter getrennt ist.
 */

const API_ROOT = path.resolve(import.meta.dirname, "..", "..");

const IMMUTABLE = ["id", "createdAt", "createdBy", "source"];

describe("Bauplan: immutable Felder nicht im Update-Payload (INV-TEST-005)", () => {
  it("REST updateSchema (routes/invariants.ts) enthält keines der 4 immutable Felder", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/routes/invariants.ts"),
      /const updateSchema = z\.object\(/,
    );
    const keys = topLevelKeys(block);
    const leaked = IMMUTABLE.filter((f) => keys.includes(f));
    expect(leaked, `updateSchema enthält immutable Feld(er): ${leaked.join(", ")}`).toEqual([]);
  });

  it("MCP update_invariant-Tool-Schema (mcp/server.ts) enthält keines von createdAt/createdBy/source", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/mcp/server.ts"),
      /"update_invariant",[\s\S]*?\{/,
    );
    const keys = topLevelKeys(block);
    const checked = IMMUTABLE.filter((f) => f !== "id"); // id ist der MCP-Identifier-Parameter
    const leaked = checked.filter((f) => keys.includes(f));
    expect(
      leaked,
      `update_invariant-Schema enthält immutable Feld(er): ${leaked.join(", ")}`,
    ).toEqual([]);
  });
});

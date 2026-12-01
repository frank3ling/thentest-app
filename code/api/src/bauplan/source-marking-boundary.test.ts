import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { extractBlock, topLevelKeys } from "./_helpers.js";

/**
 * INV-TEST-006 (teststrategie.md) — `source` ("human"/"ai") wird ausschließlich aus dem
 * Auth-Mechanismus abgeleitet (Session-Cookie → "human", System-Token → "ai"), nie aus
 * client-gesteuerten Eingaben.
 *
 * Laufzeitverhalten ist bereits durch routes/source-marking.test.ts integrationsgetestet
 * ("ignores a client source override", "marks token-created invariants as ai regardless
 * of the request body"). Dieser Bauplan-Test sichert die strukturelle Seite: weder das
 * POST-Body-Schema noch der Service-Input-Typ dürfen jemals ein `source`-Feld annehmen —
 * sonst könnte ein künftiger Refactor den Client-Override wieder öffnen, ohne dass ein
 * bestehender Integrationstest ihn zwangsläufig fängt (z.B. wenn gleichzeitig ein neuer
 * Body-Pfad ergänzt wird, den die alten Tests nicht abdecken).
 */

const API_ROOT = path.resolve(import.meta.dirname, "..", "..");

describe("Bauplan: source ausschließlich aus Auth-Kontext, nie aus Client-Input (INV-TEST-006)", () => {
  it("POST-Body-Schema (invariantFields, schemas/invariant.ts) enthält kein source-Feld", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/schemas/invariant.ts"),
      /export const invariantFields = \{/,
    );
    expect(topLevelKeys(block)).not.toContain("source");
    const routes = fs.readFileSync(path.join(API_ROOT, "src/routes/invariants.ts"), "utf-8");
    expect(routes).toMatch(/createInvariantSchema\.safeParse/);
  });

  it("CreateInvariantInput-Interface (invariant.service.ts) enthält kein source-Feld", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/services/invariant.service.ts"),
      /export interface CreateInvariantInput \{/,
    );
    expect(topLevelKeys(block)).not.toContain("source");
  });

  it("auth.middleware.ts setzt source hart codiert pro Auth-Mechanismus (human bei Session, ai bei System-Token)", () => {
    const content = fs.readFileSync(
      path.join(API_ROOT, "src/middleware/auth.middleware.ts"),
      "utf-8",
    );
    // Beide Zuweisungen müssen String-Literale sein — keine Variable, die von
    // Request-Headern/Body abhängen könnte.
    expect(content).toMatch(/source:\s*"human"/);
    expect(content).toMatch(/source:\s*"ai"/);
  });

  it("createInvariant übernimmt source aus auth, nicht aus fields (invariant.service.ts)", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/services/invariant.service.ts"),
      /async createInvariant\(/,
    );
    expect(block).toMatch(/source:\s*auth\.source/);
    expect(block).not.toMatch(/source:\s*fields\.source/);
  });
});

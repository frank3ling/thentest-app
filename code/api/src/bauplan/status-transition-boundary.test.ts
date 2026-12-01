import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { extractBlock, topLevelKeys } from "./_helpers.js";

/**
 * INV-TEST-004 (teststrategie.md) — Statusübergänge entstehen ausschließlich im
 * dafür vorgesehenen Transition-Pfad (PATCH /:id/status → invariantService.changeStatus);
 * kein Feld-Update-Typ (Zod-Schema, Service-Input-Interface) trägt `status`.
 *
 * Das Laufzeitverhalten (PATCH /:id mit status im Body → 400) ist bereits durch
 * routes/invariants.test.ts ("cannot update status via field PATCH") integrationsgetestet.
 * Dieser Bauplan-Test sichert stattdessen die strukturelle Seite ab: ein künftiger
 * Refactor kann `status` nicht wieder in einen Feld-Update-Typ einschleusen, ohne dass
 * hier etwas rot wird — unabhängig davon, ob dabei auch der Laufzeit-Guard entfernt würde.
 */

const API_ROOT = path.resolve(import.meta.dirname, "..", "..");

describe("Bauplan: Statustrennung — kein Feld-Update-Typ trägt status (INV-TEST-004)", () => {
  it("invariantFields (schemas/invariant.ts, Basis des REST-Updates) enthält kein status-Feld", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/schemas/invariant.ts"),
      /export const invariantFields = \{/,
    );
    expect(topLevelKeys(block)).not.toContain("status");
  });

  it("UpdateInvariantInput-Interface (invariant.service.ts) enthält kein status-Feld", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/services/invariant.service.ts"),
      /export interface UpdateInvariantInput \{/,
    );
    expect(topLevelKeys(block)).not.toContain("status");
  });

  it("PATCH /:id (Feld-Update) hat einen expliziten Laufzeit-Guard gegen status im Body", () => {
    const patchIdBlock = extractBlock(
      path.join(API_ROOT, "src/routes/invariants.ts"),
      /app\.patch\("\/:id",\s*async/,
    );
    expect(patchIdBlock).toMatch(/"status" in body/);
    // Sanity: der Guard muss vor dem Schema-Parse stehen, sonst würde ein
    // status-Feld erst validiert statt sofort abgelehnt.
    const guardIdx = patchIdBlock.indexOf('"status" in body');
    const parseIdx = patchIdBlock.indexOf("updateInvariantSchema.safeParse");
    expect(guardIdx).toBeGreaterThan(-1);
    expect(guardIdx).toBeLessThan(parseIdx);
  });

  it("PATCH /:id/status ist eine eigene Route mit eigenem Schema (transitionSchema)", () => {
    const filePath = path.join(API_ROOT, "src/routes/invariants.ts");
    const content = fs.readFileSync(filePath, "utf-8");
    expect(content).toMatch(/app\.patch\("\/:id\/status",\s*requireSession/);

    const transitionBlock = extractBlock(filePath, /const transitionSchema = z\.object\(/);
    expect(topLevelKeys(transitionBlock)).toContain("status");
  });
});

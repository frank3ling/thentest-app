import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { extractBlock, topLevelKeys } from "./_helpers.js";

/**
 * INV-TEST-004 (teststrategie.md) — status transitions happen only in the dedicated
 * transition path (PATCH /:id/status → invariantService.changeStatus);
 * no field update type (Zod schema, service input interface) carries `status`.
 *
 * The runtime behavior (PATCH /:id with status in the body → 400) is already covered by
 * integration tests in routes/invariants.test.ts ("cannot update status via field PATCH").
 * This blueprint test guards the structural side instead: a future refactor cannot sneak
 * `status` back into a field update type without something turning red here — regardless
 * of whether the runtime guard is removed at the same time.
 */

const API_ROOT = path.resolve(import.meta.dirname, "..", "..");

describe("Blueprint: status separation — no field update type carries status (INV-TEST-004)", () => {
  it("invariantFields (schemas/invariant.ts, basis of the REST update) has no status field", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/schemas/invariant.ts"),
      /export const invariantFields = \{/,
    );
    expect(topLevelKeys(block)).not.toContain("status");
  });

  it("UpdateInvariantInput interface (invariant.service.ts) has no status field", () => {
    const block = extractBlock(
      path.join(API_ROOT, "src/services/invariant.service.ts"),
      /export interface UpdateInvariantInput \{/,
    );
    expect(topLevelKeys(block)).not.toContain("status");
  });

  it("PATCH /:id (field update) has an explicit runtime guard against status in the body", () => {
    const patchIdBlock = extractBlock(
      path.join(API_ROOT, "src/routes/invariants.ts"),
      /app\.patch\("\/:id",\s*async/,
    );
    expect(patchIdBlock).toMatch(/"status" in body/);
    // Sanity: the guard must come before the schema parse, otherwise a
    // status field would be validated first instead of rejected right away.
    const guardIdx = patchIdBlock.indexOf('"status" in body');
    const parseIdx = patchIdBlock.indexOf("updateInvariantSchema.safeParse");
    expect(guardIdx).toBeGreaterThan(-1);
    expect(guardIdx).toBeLessThan(parseIdx);
  });

  it("PATCH /:id/status is a separate route with its own schema (transitionSchema)", () => {
    const filePath = path.join(API_ROOT, "src/routes/invariants.ts");
    const content = fs.readFileSync(filePath, "utf-8");
    expect(content).toMatch(/app\.patch\("\/:id\/status",\s*requireSession/);

    const transitionBlock = extractBlock(filePath, /const transitionSchema = z\s*\.object\(/);
    // Only `status` (INV-MGMT-010, PR-137).
    expect(topLevelKeys(transitionBlock)).toEqual(["status"]);
  });
});

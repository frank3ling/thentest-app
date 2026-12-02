import { describe, expect, it } from "vitest";
import { app } from "../index.js";

/**
 * INV-TEST-003 (teststrategie.md) — no DELETE handler except those on a named,
 * justified exception list.
 *
 * Checked in both directions (INV-TEST-001): a new DELETE hit without an entry is
 * red; a list entry without a matching hit in the router tree is red as well
 * (no silent amnesty for dead exceptions).
 */

interface AllowedDelete {
  path: string;
  reason: string;
  since: string;
}

const ALLOWED_DELETES: AllowedDelete[] = [
  {
    path: "/api/v1/admin/tokens/:id",
    reason:
      "System token revoke — soft delete via the revokedAt column (see auth.md), no row delete.",
    since: "2026-07-21",
  },
  {
    path: "/api/v1/admin/users/:id/sessions",
    reason: "Session invalidation (logout all) — deletes session records, not a core entity.",
    since: "2026-07-21",
  },
  {
    path: "/api/v1/admin/users/:id",
    reason:
      "GDPR Art. 17 (right to erasure), INV-AUTH-006 — first anonymizes createdBy/updatedBy references " +
      "in invariants/protocols/tokens/invites, then deletes only the user record itself " +
      "(user.service.ts:deleteUser). Invariants and protocols themselves stay untouched — the " +
      "no-delete rule protects core data, not personal data.",
    since: "2026-07-21",
  },
];

describe("Blueprint: no DELETE handler outside the exception list (INV-TEST-003, INV-TEST-001)", () => {
  const registeredDeletePaths = Array.from(
    new Set(app.routes.filter((r) => r.method === "DELETE").map((r) => r.path)),
  );

  it("every registered DELETE path is on the exception list", () => {
    const allowedPaths = new Set(ALLOWED_DELETES.map((a) => a.path));
    const unlisted = registeredDeletePaths.filter((p) => !allowedPaths.has(p));
    expect(
      unlisted,
      `New DELETE handlers without an entry in ALLOWED_DELETES: ${unlisted.join(", ")}`,
    ).toEqual([]);
  });

  it("every exception list entry has a matching DELETE handler (no dead entries)", () => {
    const registered = new Set(registeredDeletePaths);
    const dead = ALLOWED_DELETES.filter((a) => !registered.has(a.path));
    expect(
      dead.map((a) => a.path),
      `Exception list entries without a matching hit in the code (probably removed; clean up the entry): ${dead
        .map((a) => a.path)
        .join(", ")}`,
    ).toEqual([]);
  });

  it("every exception list entry has a non-empty reason and a date", () => {
    for (const a of ALLOWED_DELETES) {
      expect(a.reason.length, `${a.path} has no reason`).toBeGreaterThan(10);
      expect(a.since, `${a.path} has no date`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

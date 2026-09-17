import { describe, expect, it } from "vitest";
import { app } from "../index.js";

/**
 * INV-TEST-003 (teststrategie.md) — kein DELETE-Handler außer einer benannten,
 * begründeten Ausnahmeliste.
 *
 * Bidirektional geprüft (INV-TEST-001): ein neuer DELETE-Fund ohne Eintrag ist
 * rot; ein Listeneintrag ohne passenden Fund im Router-Baum ist ebenfalls rot
 * (keine stille Amnestie für tote Ausnahmen).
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
      "System-Token-Revoke — Soft-Delete über revokedAt-Spalte (siehe auth.md), kein Row-Delete.",
    since: "2026-07-21",
  },
  {
    path: "/api/v1/admin/users/:id/sessions",
    reason: "Session-Invalidierung (Logout-All) — löscht Session-Datensätze, keine Kernentität.",
    since: "2026-07-21",
  },
  {
    path: "/api/v1/admin/users/:id",
    reason:
      "DSGVO Art. 17 (Recht auf Löschung), INV-AUTH-006 — anonymisiert createdBy/updatedBy-Referenzen " +
      "in Invarianten/Protokollen/Tokens/Invites zuerst, löscht danach nur den User-Datensatz selbst " +
      "(user.service.ts:deleteUser). Invarianten und Protokolle selbst bleiben unberührt — die " +
      "Kein-Delete-Regel schützt Kerndaten, nicht Personenbezug.",
    since: "2026-07-21",
  },
];

describe("Bauplan: kein DELETE-Handler außer Ausnahmeliste (INV-TEST-003, INV-TEST-001)", () => {
  const registeredDeletePaths = Array.from(
    new Set(app.routes.filter((r) => r.method === "DELETE").map((r) => r.path)),
  );

  it("jeder registrierte DELETE-Pfad steht auf der Ausnahmeliste", () => {
    const allowedPaths = new Set(ALLOWED_DELETES.map((a) => a.path));
    const unlisted = registeredDeletePaths.filter((p) => !allowedPaths.has(p));
    expect(
      unlisted,
      `Neue DELETE-Handler ohne Eintrag in ALLOWED_DELETES: ${unlisted.join(", ")}`,
    ).toEqual([]);
  });

  it("jeder Ausnahmelisten-Eintrag hat einen passenden DELETE-Handler (keine toten Einträge)", () => {
    const registered = new Set(registeredDeletePaths);
    const dead = ALLOWED_DELETES.filter((a) => !registered.has(a.path));
    expect(
      dead.map((a) => a.path),
      `Ausnahmelisten-Einträge ohne passenden Codefund (vermutlich entfernt, Eintrag aufräumen): ${dead
        .map((a) => a.path)
        .join(", ")}`,
    ).toEqual([]);
  });

  it("jeder Ausnahmelisten-Eintrag hat eine nicht-leere Begründung und ein Datum", () => {
    for (const a of ALLOWED_DELETES) {
      expect(a.reason.length, `${a.path} hat keine Begründung`).toBeGreaterThan(10);
      expect(a.since, `${a.path} hat kein Datum`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

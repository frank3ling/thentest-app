import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * INV-TEST-007 (teststrategie.md) — kein `console.log`/`console.debug` in
 * `code/api/src/` und `code/frontend/src/` außerhalb von Scripts/Seeds, außer auf einer
 * datierten, begründeten Ausnahmeliste. Bidirektional geprüft (INV-TEST-001): ein neuer
 * Fund ohne Eintrag ist rot, ein Listeneintrag ohne passenden Fund ebenfalls (tote Ausnahme).
 */

const API_ROOT = path.resolve(import.meta.dirname, "..", "..");
const FRONTEND_ROOT = path.resolve(API_ROOT, "..", "frontend");

interface AllowedConsole {
  path: string;
  reason: string;
  since: string;
}

const ALLOWED_CONSOLE: AllowedConsole[] = [
  {
    path: "code/api/src/index.ts",
    reason:
      "Server-Lifecycle-Log (Start, Migrationen, graceful shutdown) — es gibt kein " +
      "Logging-Framework; das sind Betriebsmeldungen für den Operator (stdout einer " +
      "MVP-Single-Instance), kein Debug-Rückstand.",
    since: "2026-09-16",
  },
  {
    path: "code/api/src/services/bootstrap.service.ts",
    reason:
      "Initial-Admin- bzw. Admin-Reset-Invite-Banner — einziger Kanal, um das " +
      "einmalige Invite-Token an den Operator auszuliefern, solange kein E-Mail-Versand " +
      "existiert. Bewusste Ausgabe, kein Debug-Code.",
    since: "2026-09-16",
  },
];

function walk(dir: string, exclude: RegExp[]): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (exclude.some((re) => re.test(full))) continue;
    if (entry.isDirectory()) {
      out.push(...walk(full, exclude));
    } else if (/\.(ts|svelte)$/.test(entry.name) && !/\.(test|spec)\.ts$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function findConsoleLogFiles(root: string, exclude: RegExp[]): string[] {
  const hits: string[] = [];
  for (const file of walk(root, exclude)) {
    const content = fs.readFileSync(file, "utf-8");
    if (/console\.(log|debug)\(/.test(content)) {
      hits.push(file);
    }
  }
  return hits;
}

describe("Bauplan: kein console.log/console.debug außer Ausnahmeliste (INV-TEST-007, INV-TEST-001)", () => {
  const apiHits = findConsoleLogFiles(path.join(API_ROOT, "src"), [
    /\/src\/persistence\/seeds\//,
    /\/src\/bauplan\//, // dieser Testordner selbst prüft Quelltext, produziert keine eigene Ausgabe
  ]).map((f) => "code/api/" + path.relative(API_ROOT, f));

  const frontendHits = findConsoleLogFiles(path.join(FRONTEND_ROOT, "src"), []).map(
    (f) => "code/frontend/" + path.relative(FRONTEND_ROOT, f),
  );

  const allHits = [...apiHits, ...frontendHits];

  it("jeder Fundort mit console.log/console.debug steht auf der Ausnahmeliste", () => {
    const allowedPaths = new Set(ALLOWED_CONSOLE.map((a) => a.path));
    const unlisted = allHits.filter((f) => !allowedPaths.has(f));
    expect(
      unlisted,
      `console.log/console.debug ohne Eintrag in ALLOWED_CONSOLE: ${unlisted.join(", ")}`,
    ).toEqual([]);
  });

  it("jeder Ausnahmelisten-Eintrag hat einen passenden Fund (keine toten Einträge)", () => {
    const found = new Set(allHits);
    const dead = ALLOWED_CONSOLE.filter((a) => !found.has(a.path));
    expect(
      dead.map((a) => a.path),
      `Ausnahmelisten-Einträge ohne Fund (vermutlich entfernt, Eintrag aufräumen): ${dead
        .map((a) => a.path)
        .join(", ")}`,
    ).toEqual([]);
  });

  it("jeder Ausnahmelisten-Eintrag hat eine nicht-leere Begründung und ein Datum", () => {
    for (const a of ALLOWED_CONSOLE) {
      expect(a.reason.length, `${a.path} hat keine Begründung`).toBeGreaterThan(10);
      expect(a.since, `${a.path} hat kein Datum`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

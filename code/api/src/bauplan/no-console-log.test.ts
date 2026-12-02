import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * INV-TEST-007 (teststrategie.md) — no `console.log`/`console.debug` in
 * `code/api/src/` and `code/frontend/src/` outside scripts/seeds, except on a dated,
 * justified exception list. Checked in both directions (INV-TEST-001): a new hit without
 * an entry is red, and so is a list entry without a matching hit (dead exception).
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
      "Server lifecycle log (start, migrations, graceful shutdown) — there is no " +
      "logging framework; these are operational messages for the operator (stdout of an " +
      "MVP single instance), not leftover debug output.",
    since: "2026-09-16",
  },
  {
    path: "code/api/src/services/bootstrap.service.ts",
    reason:
      "Initial-admin and admin-reset invite banner — the only channel to deliver the " +
      "one-time invite token to the operator while there is no email delivery. " +
      "Intentional output, not debug code.",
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

describe("Blueprint: no console.log/console.debug outside the exception list (INV-TEST-007, INV-TEST-001)", () => {
  const apiHits = findConsoleLogFiles(path.join(API_ROOT, "src"), [
    /\/src\/persistence\/seeds\//,
    /\/src\/bauplan\//, // this test folder only checks source code and produces no output of its own
  ]).map((f) => "code/api/" + path.relative(API_ROOT, f));

  const frontendHits = findConsoleLogFiles(path.join(FRONTEND_ROOT, "src"), []).map(
    (f) => "code/frontend/" + path.relative(FRONTEND_ROOT, f),
  );

  const allHits = [...apiHits, ...frontendHits];

  it("every file with console.log/console.debug is on the exception list", () => {
    const allowedPaths = new Set(ALLOWED_CONSOLE.map((a) => a.path));
    const unlisted = allHits.filter((f) => !allowedPaths.has(f));
    expect(
      unlisted,
      `console.log/console.debug without an entry in ALLOWED_CONSOLE: ${unlisted.join(", ")}`,
    ).toEqual([]);
  });

  it("every exception list entry has a matching hit (no dead entries)", () => {
    const found = new Set(allHits);
    const dead = ALLOWED_CONSOLE.filter((a) => !found.has(a.path));
    expect(
      dead.map((a) => a.path),
      `Exception list entries without a hit (probably removed; clean up the entry): ${dead
        .map((a) => a.path)
        .join(", ")}`,
    ).toEqual([]);
  });

  it("every exception list entry has a non-empty reason and a date", () => {
    for (const a of ALLOWED_CONSOLE) {
      expect(a.reason.length, `${a.path} has no reason`).toBeGreaterThan(10);
      expect(a.since, `${a.path} has no date`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

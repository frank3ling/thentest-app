import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * F-API-182 — dev data keeps the product's guarantees:
 * - INV-COMPL-006: every password hash goes through `hashPassword` (Argon2id, 32-byte salt);
 *   a bare `argon2.hash(...)` uses the library's 16-byte default salt.
 * - INV-COMPL-002: seeded attachments are same-origin, so the frontend loads nothing from
 *   another host — in Vite dev there is no CSP to stop it.
 */

const SRC = path.resolve(import.meta.dirname, "..");
const SEEDS = path.join(SRC, "persistence", "seeds");
const HASH_HOME = path.join(SRC, "services", "auth.utils.ts");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return p.endsWith(".ts") && !p.endsWith(".test.ts") ? [p] : [];
  });
}

describe("seed hygiene (F-API-182)", () => {
  it("argon2.hash is called only inside hashPassword (INV-COMPL-006)", () => {
    const offenders = sourceFiles(SRC).filter(
      (f) => f !== HASH_HOME && /argon2\.hash\(/.test(fs.readFileSync(f, "utf-8")),
    );
    expect(offenders.map((f) => path.relative(SRC, f))).toEqual([]);
    expect(fs.readFileSync(HASH_HOME, "utf-8")).toMatch(/export function hashPassword/);
  });

  it("seeded attachments point to the same origin (INV-COMPL-002)", () => {
    const external = sourceFiles(SEEDS).flatMap((f) =>
      [...fs.readFileSync(f, "utf-8").matchAll(/^\s*url:\s*["'`]([^"'`]+)/gm)]
        .map((m) => m[1])
        .filter((url) => !url.startsWith("/"))
        .map((url) => `${path.basename(f)}: ${url}`),
    );
    expect(external).toEqual([]);
  });
});

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Persistence boundary enforcement (INV-DB-004).
 *
 * Driver and Drizzle-dialect imports must live only in the persistence boundary
 * modules. Every other module talks to the database through that boundary, so a
 * future backend (e.g. MongoDB) can be added without touching services/routes.
 * See spec/persistence.md.
 */

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "..");

// The only directory allowed to import a driver or a Drizzle dialect module:
// the persistence boundary modules (db.ts, tables.ts, schema.ts, schema.pg.ts).
const BOUNDARY_DIR = "persistence";

// Drivers + Drizzle dialect/migrator modules that must not leak past the boundary.
const FORBIDDEN =
  /(?:from\s+|import\(\s*)["'](pg|better-sqlite3|@libsql\/client|drizzle-orm\/(?:sqlite-core|pg-core|libsql|node-postgres)(?:\/migrator)?)["']/;

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    // The persistence boundary modules are the one place drivers may be imported.
    if (entry === BOUNDARY_DIR) continue;
    // Test files, setups, and global setup scripts are not part of the application data path.
    if (
      entry.endsWith(".test.ts") ||
      entry.includes("test-setup") ||
      entry.includes("test-global-setup")
    ) {
      continue;
    }
    if (statSync(full).isDirectory()) out.push(...tsFiles(full));
    else if (entry.endsWith(".ts")) out.push(full);
  }
  return out;
}

describe("Persistence boundary (INV-DB-004)", () => {
  it("no module outside the boundary imports a driver or Drizzle dialect", () => {
    const offenders: string[] = [];
    for (const file of tsFiles(SRC)) {
      const rel = file.slice(SRC.length + 1);
      if (FORBIDDEN.test(readFileSync(file, "utf-8"))) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });
});

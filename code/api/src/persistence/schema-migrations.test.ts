import { describe, it, expect } from "vitest";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { is, sql } from "drizzle-orm";
import { db } from "./db.js";
import * as schema from "./schema.js";

/**
 * The migrated database must match what schema.ts declares (F-API-178). The test DB is built
 * from the migrations (test-setup.ts), so this compares the two sources production relies on.
 */

const tables = Object.values(schema).filter((v) => is(v, SQLiteTable)) as SQLiteTable[];

type FkRow = { table: string; from: string; to: string; on_delete: string };
type ColRow = { name: string; notnull: number };
type IdxRow = { name: string; unique: number; origin: string };

/**
 * Columns from the first migration (0000) that schema.ts no longer declares and the code neither
 * reads nor writes; agent/session/release/context now go to protocol labels. Old installations
 * may still hold data in them, and protocols are append-only, so the columns stay (F-API-178).
 * Checked both ways: a listed column that is gone fails the test too.
 */
const LEGACY_COLUMNS: Record<string, string[]> = {
  invariants: ["status_history"],
  protocol_entries: ["agent", "session_id", "release", "notes", "context"],
};

describe("migrations match schema.ts (F-API-178)", () => {
  it("finds the tables", () => {
    expect(tables.length).toBeGreaterThanOrEqual(8);
  });

  for (const table of tables) {
    const config = getTableConfig(table);

    it(`${config.name}: same foreign keys`, async () => {
      const declared = config.foreignKeys
        .map((fk) => {
          const ref = fk.reference();
          return [
            ref.columns.map((c) => c.name).join(","),
            getTableConfig(ref.foreignTable).name,
            ref.foreignColumns.map((c) => c.name).join(","),
            (fk.onDelete ?? "no action").toUpperCase(),
          ].join(" → ");
        })
        .sort();
      const rows = (await db.all(
        sql.raw(`PRAGMA foreign_key_list(\`${config.name}\`)`),
      )) as (FkRow & { to: string })[];
      const actual = rows
        .map((r) => [r.from, r.table, r.to, r.on_delete.toUpperCase()].join(" → "))
        .sort();
      expect(actual).toEqual(declared);
    });

    it(`${config.name}: same indexes`, async () => {
      const declared = [
        ...config.indexes.map((i) => `${i.config.name}:${i.config.unique ? 1 : 0}`),
        ...config.columns.filter((c) => c.isUnique).map((c) => `${config.name}_${c.name}_unique:1`),
      ].sort();
      const rows = (await db.all(sql.raw(`PRAGMA index_list(\`${config.name}\`)`))) as IdxRow[];
      const actual = rows
        .filter((r) => r.origin === "c")
        .map((r) => `${r.name}:${r.unique}`)
        .sort();
      expect(actual).toEqual(declared);
    });

    it(`${config.name}: same columns and NOT NULL`, async () => {
      const legacy = (LEGACY_COLUMNS[config.name] ?? []).map((c) => `${c}:0`);
      const declared = [
        ...config.columns.map((c) => `${c.name}:${c.notNull ? 1 : 0}`),
        ...legacy,
      ].sort();
      const rows = (await db.all(sql.raw(`PRAGMA table_info(\`${config.name}\`)`))) as ColRow[];
      const actual = rows.map((r) => `${r.name}:${r.notnull}`).sort();
      expect(actual).toEqual(declared);
    });
  }
});

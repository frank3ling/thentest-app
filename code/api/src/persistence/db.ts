import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { createClient } from "@libsql/client";
import * as schema from "./schema.js";

/**
 * Database — see products/thentest/spec/persistence.md.
 *
 * Embedded SQLite via the async libSQL client, WAL mode (INV-DB-001). The file
 * path comes from DATABASE_PATH, defaulting to ./data/invariants.db. Driver
 * specifics stay inside this boundary module (INV-DB-004).
 */
export const databasePath = process.env.DATABASE_PATH || "./data/invariants.db";

const client = createClient({ url: `file:${databasePath}` });
client.execute("PRAGMA journal_mode = WAL;").catch((err) => {
  console.error("[db] Failed to set WAL mode:", err);
});
client.execute("PRAGMA foreign_keys = ON;").catch((err) => {
  console.error("[db] Failed to enable foreign keys:", err);
});

export const db: LibSQLDatabase<typeof schema> = drizzle(client, { schema });

// Both a full DB handle and a transaction handle expose the same query-builder
// surface the repositories use (select/insert/update/delete). Parameters<...>
// extracts the transaction callback's argument type, so `any` is not needed
// to bridge the two (F-API-120).
export type TxClient = typeof db | Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];

/**
 * Liveness query against the database (INV-DB-006). Resolves when the
 * database answers, rejects when it is unreachable.
 */
export async function ping(): Promise<void> {
  await client.execute("SELECT 1");
}

/**
 * Run the SQLite schema migrations from ./drizzle/sqlite (INV-DB-003). Kept
 * inside the boundary module so no migrator import leaks to call sites
 * (INV-DB-004). Rejects on failure so the caller can abort startup rather than
 * serve on an inconsistent schema.
 */
export async function runMigrations(): Promise<void> {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  await migrate(db, { migrationsFolder: "./drizzle/sqlite" });
}

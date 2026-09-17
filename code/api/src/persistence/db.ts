import { drizzle as drizzleLibsql, type LibSQLDatabase } from "drizzle-orm/libsql";
import { createClient } from "@libsql/client";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as sqliteSchema from "./schema.js";
import * as pgSchema from "./schema.pg.js";

/**
 * Database backend selection — see products/thentest/spec/persistence.md.
 *
 *   DATABASE_URL (Postgres DSN)  >  DATABASE_PATH (embedded SQLite)  >  default file
 *
 * The whole data layer is async (await) so a single code path serves both
 * embedded SQLite (libSQL) and PostgreSQL. Exactly one backend is active per
 * instance (INV-DB-001, INV-DB-005). `db` is typed against the SQLite schema so
 * the rest of the codebase stays dialect-agnostic; the active table objects
 * (see ./tables.ts) carry the correct dialect at runtime.
 */
/** The active backend, fixed at startup (INV-DB-001, INV-DB-005). */
export const backend: "postgres" | "sqlite" = process.env.DATABASE_URL ? "postgres" : "sqlite";

// Liveness probe against the active backend. Kept inside this boundary module so
// driver specifics never leak to services/routes (INV-DB-004) and so the rest of
// the codebase avoids sqlite-specific sync terminators. Returns nothing; throws
// when the database is unreachable.
let pingImpl: () => Promise<void>;

function createDb() {
  if (process.env.DATABASE_URL) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    // node-postgres emits "error" on the pool when an idle client loses its
    // backend connection (e.g. the server is stopped/restarted). Without a
    // listener, Node treats that as an uncaught exception and crashes the
    // process even though no in-flight query was affected.
    pool.on("error", (err) => {
      console.error("[db] Postgres pool error (idle client lost connection):", err.message);
    });
    pingImpl = async () => {
      await pool.query("SELECT 1");
    };
    return drizzlePg(pool, { schema: pgSchema });
  }

  const databasePath = process.env.DATABASE_PATH || "./data/invariants.db";
  const client = createClient({ url: `file:${databasePath}` });
  client.execute("PRAGMA journal_mode = WAL;").catch((err) => {
    console.error("[db] Failed to set WAL mode:", err);
  });
  client.execute("PRAGMA foreign_keys = ON;").catch((err) => {
    console.error("[db] Failed to enable foreign keys:", err);
  });
  pingImpl = async () => {
    await client.execute("SELECT 1");
  };
  return drizzleLibsql(client, { schema: sqliteSchema });
}

export const db = createDb() as unknown as LibSQLDatabase<typeof sqliteSchema>;

// Both a full DB handle and a transaction handle expose the same query-builder
// surface the repositories use (select/insert/update/delete). Parameters<...>
// extracts the transaction callback's argument type, so `any` is no longer needed
// to bridge the two (F-API-120).
export type TxClient = typeof db | Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];

/**
 * Liveness query against the active backend (INV-DB-006). Resolves when the
 * database answers, rejects when it is unreachable.
 */
export async function ping(): Promise<void> {
  await pingImpl();
}

/**
 * Run schema migrations for the active backend (INV-DB-003). Each backend has
 * its own migration set (the SQLite and PostgreSQL dialects are not
 * interchangeable). Kept inside the boundary module so no dialect/migrator
 * import leaks to call sites (INV-DB-004). Rejects on failure so the caller can
 * abort startup rather than serve on an inconsistent schema.
 */
export async function runMigrations(): Promise<void> {
  if (backend === "postgres") {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder: "./drizzle/postgres" });
  } else {
    const { migrate } = await import("drizzle-orm/libsql/migrator");
    await migrate(db, { migrationsFolder: "./drizzle/sqlite" });
  }
}

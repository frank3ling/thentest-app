import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { createClient, type Client, type Transaction } from "@libsql/client";
import { readFileSync } from "fs";
import * as schema from "./schema.js";

/**
 * Database.
 *
 * Embedded SQLite via the async libSQL client, WAL mode (INV-DB-001). The file
 * path comes from DATABASE_PATH, defaulting to ./data/invariants.db. Driver
 * specifics stay inside this boundary module (INV-DB-004).
 */
export const databasePath = process.env.DATABASE_PATH || "./data/invariants.db";

/**
 * One database access at a time while a transaction is open.
 *
 * libSQL hands its connection to a transaction and opens a second one for whatever comes next.
 * The driver is synchronous underneath, so a second writer on that connection cannot wait for
 * the first: it fails at once with SQLITE_BUSY and the request ends in 500 (two CI jobs
 * reporting at the same moment). A transaction therefore holds a lock from BEGIN until
 * commit, rollback or close; statements and transactions outside it queue behind it.
 * Statements inside the transaction use its own handle and do not queue.
 */
function serialized(raw: Client): Client {
  let tail: Promise<void> = Promise.resolve();
  const acquire = (): Promise<() => void> => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const previous = tail;
    tail = previous.then(() => held);
    return previous.then(() => release);
  };
  const queued =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      const release = await acquire();
      try {
        return await fn(...args);
      } finally {
        release();
      }
    };

  const transaction = async (...args: Parameters<Client["transaction"]>): Promise<Transaction> => {
    const releaseLock = await acquire();
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      releaseLock();
    };
    let tx: Transaction;
    try {
      tx = await raw.transaction(...args);
    } catch (err) {
      release();
      throw err;
    }
    const finish = <R>(result: Promise<R>): Promise<R> => result.finally(release);
    return new Proxy(tx, {
      get(target, prop) {
        if (prop === "commit") return () => finish(target.commit());
        if (prop === "rollback") return () => finish(target.rollback());
        if (prop === "close")
          return () => {
            target.close();
            release();
          };
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  };

  return new Proxy(raw, {
    get(target, prop) {
      if (prop === "transaction") return transaction;
      const value = Reflect.get(target, prop, target);
      if (
        prop === "execute" ||
        prop === "batch" ||
        prop === "executeMultiple" ||
        prop === "migrate"
      ) {
        return queued((value as (...a: unknown[]) => Promise<unknown>).bind(target));
      }
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

const client = serialized(createClient({ url: `file:${databasePath}` }));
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
  const lastApplied = await lastAppliedMigration();
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } catch (err) {
    const name = failedMigrationName(lastApplied, err);
    throw new Error(`Migration ${name} failed: ${(err as Error).message}`, { cause: err });
  }
}

const MIGRATIONS_FOLDER = "./drizzle/sqlite";

/** created_at of the newest applied migration; 0 on a fresh database. */
async function lastAppliedMigration(): Promise<number> {
  try {
    const rs = await client.execute("SELECT max(created_at) AS last FROM __drizzle_migrations");
    return Number(rs.rows[0]?.last ?? 0);
  } catch {
    return 0; // no bookkeeping table yet
  }
}

/**
 * Name the migration a failed batch belongs to (INV-DB-003, F-API-180). The migrator runs the
 * statements of every pending migration, each followed by one bookkeeping insert, as a single
 * batch; libsql reports the index of the failing statement in that batch.
 */
function failedMigrationName(lastApplied: number, err: unknown): string {
  const journal = JSON.parse(readFileSync(`${MIGRATIONS_FOLDER}/meta/_journal.json`, "utf8")) as {
    entries: { tag: string; when: number }[];
  };
  const pending = journal.entries.filter((e) => e.when > lastApplied);
  const index = (err as { statementIndex?: number }).statementIndex;
  if (index === undefined) return pending[0]?.tag ?? "(unknown)";
  let offset = 0;
  for (const entry of pending) {
    const sql = readFileSync(`${MIGRATIONS_FOLDER}/${entry.tag}.sql`, "utf8");
    const statements = sql.split("--> statement-breakpoint").length;
    if (index < offset + statements + 1) return entry.tag;
    offset += statements + 1;
  }
  return pending.at(-1)?.tag ?? "(unknown)";
}

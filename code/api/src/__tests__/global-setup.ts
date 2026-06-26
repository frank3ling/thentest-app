import { rmSync, mkdirSync } from "fs";
import { execSync } from "child_process";

/**
 * Runs once before all test files.
 * - SQLite (default): deletes the test DB file for a clean slate.
 * - Postgres (DATABASE_URL set): pushes the pg schema, then truncates all tables.
 */
export async function setup() {
  if (process.env.DATABASE_URL) {
    execSync("npx drizzle-kit push --config drizzle.config.pg.ts --force", {
      env: { ...process.env },
      stdio: "pipe",
      cwd: process.cwd(),
    });
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await pool.query(
      "TRUNCATE invariants, invariant_labels, protocol_entries, protocol_labels, " +
        "system_logs, users, invites, system_tokens, password_resets RESTART IDENTITY CASCADE",
    );
    await pool.end();
    return;
  }

  mkdirSync("./data", { recursive: true });
  try {
    rmSync("./data/test.db", { force: true });
    rmSync("./data/test.db-wal", { force: true });
    rmSync("./data/test.db-shm", { force: true });
  } catch {
    // ignore
  }
}

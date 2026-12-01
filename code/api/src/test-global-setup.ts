import { rmSync, mkdirSync } from "fs";

/**
 * Runs once before all test files: deletes the SQLite test DB for a clean slate.
 */
export async function setup() {
  mkdirSync("./data", { recursive: true });
  try {
    rmSync("./data/test.db", { force: true });
    rmSync("./data/test.db-wal", { force: true });
    rmSync("./data/test.db-shm", { force: true });
  } catch {
    // ignore
  }
}

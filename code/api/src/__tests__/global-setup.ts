import { rmSync, mkdirSync } from "fs";

/**
 * Runs once before all test files — cleans the test DB.
 */
export function setup() {
  mkdirSync("./data", { recursive: true });
  try {
    rmSync("./data/test.db", { force: true });
    rmSync("./data/test.db-wal", { force: true });
    rmSync("./data/test.db-shm", { force: true });
  } catch {
    // ignore
  }
}

import { mkdirSync, existsSync } from "fs";
import { execSync } from "child_process";

// Set test environment before any imports (db.ts reads these at import time).
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-secret-minimum-32-characters-long-enough-for-hs256";
process.env.NODE_ENV = "test";

if (process.env.DATABASE_URL) {
  // PostgreSQL backend — schema is provisioned + cleaned by global-setup.
} else {
  // Embedded SQLite (libSQL) backend.
  process.env.DATABASE_PATH = "./data/test.db";
  mkdirSync("./data", { recursive: true });

  // Only push schema if DB doesn't exist yet (avoids "table already exists" on second file)
  if (!existsSync("./data/test.db")) {
    execSync("npx drizzle-kit push --force", {
      env: { ...process.env, DATABASE_PATH: "./data/test.db" },
      stdio: "pipe",
      cwd: process.cwd(),
    });
  }
}

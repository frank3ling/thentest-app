import { mkdirSync, existsSync } from "fs";
import { execSync } from "child_process";

// Set test environment before any imports (db.ts reads these at import time).
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-secret-minimum-32-characters-long-enough-for-hs256";
process.env.NODE_ENV = "test";

// Embedded SQLite test database.
process.env.DATABASE_PATH = "./data/test.db";
mkdirSync("./data", { recursive: true });

// Build the test DB from the same migrations production runs, not by pushing schema.ts —
// a pushed schema hid that the migrations lacked most foreign keys (F-API-178).
if (!existsSync("./data/test.db")) {
  execSync(
    `node --import tsx -e "import('./src/persistence/db.ts').then((m) => m.runMigrations())"`,
    {
      env: { ...process.env, DATABASE_PATH: "./data/test.db" },
      stdio: "pipe",
      cwd: process.cwd(),
    },
  );
}

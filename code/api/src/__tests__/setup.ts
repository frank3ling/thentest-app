import { mkdirSync, existsSync } from "fs";
import { execSync } from "child_process";

// Set test environment before any imports
process.env.DATABASE_PATH = "./data/test.db";
process.env.JWT_SECRET = "test-secret-minimum-32-characters-long-enough-for-hs256";
process.env.NODE_ENV = "test";

mkdirSync("./data", { recursive: true });

// Only push schema if DB doesn't exist yet (avoids "table already exists" on second file)
if (!existsSync("./data/test.db")) {
  // Push schema to test DB
  execSync("npx drizzle-kit push --force", {
    env: { ...process.env, DATABASE_PATH: "./data/test.db" },
    stdio: "pipe",
    cwd: process.cwd(),
  });
}

import { copyFileSync } from "fs";
import { randomUUID } from "crypto";

// Runs before every test file (and before db.ts reads DATABASE_PATH at import time):
// each file gets its own copy of the empty schema database built by global-setup.ts.
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-secret-minimum-32-characters-long-enough-for-hs256";
process.env.NODE_ENV = "test";

const dbPath = `./data/stryker-${randomUUID()}.db`;
copyFileSync("./data/stryker-template.db", dbPath);
process.env.DATABASE_PATH = dbPath;

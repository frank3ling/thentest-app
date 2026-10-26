import { rmSync, mkdirSync } from "fs";
import { execSync } from "child_process";

export const TEMPLATE_DB = "./data/stryker-template.db";

/**
 * Runs once per Stryker test-runner process: builds an empty schema database that every
 * test file copies (see setup.ts). The normal suite deletes test.db once per run; under
 * Stryker the same process runs the suite once per mutant, so a shared file would carry
 * rows (e.g. the per-file admin users) into the next run and fail every test on a unique
 * constraint — which Stryker would count as a killed mutant.
 */
export async function setup() {
  mkdirSync("./data", { recursive: true });
  rmSync(TEMPLATE_DB, { force: true });
  execSync("npx drizzle-kit push --force", {
    env: { ...process.env, DATABASE_PATH: TEMPLATE_DB },
    stdio: "pipe",
    cwd: process.cwd(),
  });
}

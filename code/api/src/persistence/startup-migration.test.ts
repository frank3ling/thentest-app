import { describe, it, expect } from "vitest";
import { spawnSync } from "child_process";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { createClient } from "@libsql/client";

/**
 * INV-DB-003 (F-API-180): a migration that cannot be applied aborts startup with an error that
 * names the migration, and the API never serves. Starts the real entry point as a child process.
 */
describe("startup with a failing migration (INV-DB-003)", () => {
  it("exits non-zero, names the failed migration and does not serve", async () => {
    const dir = mkdtempSync(join(tmpdir(), "thentest-mig-"));
    const dbPath = join(dir, "broken.db");
    // A table the first migration wants to create already exists → 0000 cannot be applied.
    const client = createClient({ url: `file:${dbPath}` });
    await client.execute("CREATE TABLE invariants (id text)");
    client.close();

    try {
      const run = spawnSync(process.execPath, ["--import", "tsx", "src/index.ts"], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: "development",
          DATABASE_PATH: dbPath,
          JWT_SECRET: "startup-test-secret-at-least-32-characters",
          API_PORT: "0",
        },
        encoding: "utf8",
        timeout: 30_000,
      });

      expect(run.status).toBe(1);
      expect(run.stderr).toContain("0000_remove-scope");
      expect(run.stdout).not.toContain("Server running");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 40_000);

  it("names a later migration when the earlier ones are already applied", async () => {
    const dir = mkdtempSync(join(tmpdir(), "thentest-mig-"));
    const dbPath = join(dir, "partial.db");
    const migrate = () =>
      spawnSync(
        process.execPath,
        [
          "--import",
          "tsx",
          "-e",
          "import('./src/persistence/db.ts').then((m) => m.runMigrations())",
        ],
        { cwd: process.cwd(), env: { ...process.env, DATABASE_PATH: dbPath }, encoding: "utf8" },
      );
    try {
      expect(migrate().status).toBe(0);
      // Forget the newest migration and block its first statement.
      const client = createClient({ url: `file:${dbPath}` });
      await client.execute(
        "DELETE FROM __drizzle_migrations WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations)",
      );
      await client.execute("CREATE TABLE __new_protocol_entries (id text)");
      client.close();

      const run = migrate();
      expect(run.status).not.toBe(0);
      expect(run.stderr).toContain("0010_add-foreign-keys");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 40_000);
});

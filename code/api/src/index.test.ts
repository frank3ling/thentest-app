import { describe, it, expect } from "vitest";
import { spawn, spawnSync } from "child_process";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

/**
 * INV-COMPL-012 (PR-136, F-API-193): with CORS_ORIGIN="*" the server does not start.
 * `start()` does not run under NODE_ENV=test, so the real entry point runs as a child
 * process (pattern: persistence/startup-migration.test.ts).
 */
describe("startup with CORS_ORIGIN=* (INV-COMPL-012)", () => {
  it("INV-COMPL-012: exits non-zero and never serves", () => {
    const dir = mkdtempSync(join(tmpdir(), "thentest-cors-"));
    try {
      const run = spawnSync(process.execPath, ["--import", "tsx", "src/index.ts"], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: "production",
          CORS_ORIGIN: "*",
          DATABASE_PATH: join(dir, "cors.db"),
          JWT_SECRET: "startup-test-secret-at-least-32-characters",
          API_PORT: "0",
        },
        encoding: "utf8",
        timeout: 20_000,
      });

      expect(run.status).toBe(1);
      expect(run.stderr).toContain("CORS_ORIGIN");
      expect(run.stdout).not.toContain("Server running");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

/** INV-COMPL-013 (PR-138): a TRUST_PROXY value other than true/false/empty stops the start. */
describe("startup with an invalid TRUST_PROXY (INV-COMPL-013)", () => {
  it.each(["TRUE", "1", "yes"])(
    "INV-COMPL-013: TRUST_PROXY=%s exits non-zero and never serves",
    (value) => {
      const dir = mkdtempSync(join(tmpdir(), "thentest-proxy-"));
      try {
        const run = spawnSync(process.execPath, ["--import", "tsx", "src/index.ts"], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            NODE_ENV: "production",
            TRUST_PROXY: value,
            DATABASE_PATH: join(dir, "proxy.db"),
            JWT_SECRET: "startup-test-secret-at-least-32-characters",
            API_PORT: "0",
          },
          encoding: "utf8",
          timeout: 20_000,
        });

        expect(run.status).toBe(1);
        expect(run.stderr).toContain("TRUST_PROXY");
        expect(run.stdout).not.toContain("Server running");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    30_000,
  );
});

/**
 * INV-COMPL-013: "false" and an empty value are allowed and mean false. The check runs before
 * the migrations, so reaching them shows it passed — without binding a port.
 */
describe("startup with an allowed TRUST_PROXY (INV-COMPL-013)", () => {
  it.each(["false", ""])(
    "INV-COMPL-013: TRUST_PROXY=%j passes the startup check",
    async (value) => {
      const dir = mkdtempSync(join(tmpdir(), "thentest-proxy-ok-"));
      try {
        const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            NODE_ENV: "production",
            TRUST_PROXY: value,
            DATABASE_PATH: join(dir, "proxy.db"),
            JWT_SECRET: "startup-test-secret-at-least-32-characters",
            API_PORT: "0",
          },
        });
        let stdout = "";
        let stderr = "";
        child.stderr.on("data", (d) => (stderr += d));
        const passed = await new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => resolve(false), 20_000);
          child.stdout.on("data", (d) => {
            stdout += d;
            if (stdout.includes("Running database migrations")) {
              clearTimeout(timer);
              resolve(true);
            }
          });
          child.on("exit", () => {
            clearTimeout(timer);
            resolve(false);
          });
        });
        child.kill();
        expect(stderr).not.toContain("TRUST_PROXY");
        expect(passed).toBe(true);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    30_000,
  );
});

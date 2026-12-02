import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// INV-COMPL-011 / REQ-COMPL-009 (PR-134): outside NODE_ENV development/test the server needs a
// JWT_SECRET of at least 32 characters; only development/test may generate data/jwt.key.
// getJwtSecret() caches the secret per module, so every case loads a fresh module.
const saved = { ...process.env };
let dataDir: string;

async function load() {
  vi.resetModules();
  return import("./jwt.service.js");
}

function setEnv(nodeEnv: string | undefined, secret: string | undefined) {
  if (nodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = nodeEnv;
  if (secret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = secret;
  process.env.DATABASE_PATH = path.join(dataDir, "invariants.db");
}

describe("JWT secret (INV-COMPL-011, REQ-COMPL-009)", () => {
  beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "jwt-secret-"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    process.env = { ...saved };
    fs.rmSync(dataDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it.each([undefined, "production", "staging"])(
    "NODE_ENV=%s without JWT_SECRET: refuses, names JWT_SECRET, writes no key file",
    async (nodeEnv) => {
      setEnv(nodeEnv, undefined);
      const { getJwtSecret } = await load();
      expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);
      expect(fs.existsSync(path.join(dataDir, "jwt.key"))).toBe(false);
    },
  );

  it.each([undefined, "production"])(
    "NODE_ENV=%s with a 31-character JWT_SECRET: refuses",
    async (nodeEnv) => {
      setEnv(nodeEnv, "x".repeat(31));
      const { getJwtSecret } = await load();
      expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);
    },
  );

  it("NODE_ENV unset with a 32-character JWT_SECRET: uses it", async () => {
    setEnv(undefined, "y".repeat(32));
    const { getJwtSecret } = await load();
    expect(new TextDecoder().decode(getJwtSecret())).toBe("y".repeat(32));
  });

  it.each(["development", "test"])(
    "NODE_ENV=%s without JWT_SECRET: generates data/jwt.key",
    async (nodeEnv) => {
      setEnv(nodeEnv, undefined);
      const { getJwtSecret } = await load();
      const secret = new TextDecoder().decode(getJwtSecret());
      expect(fs.readFileSync(path.join(dataDir, "jwt.key"), "utf-8").trim()).toBe(secret);
    },
  );
});

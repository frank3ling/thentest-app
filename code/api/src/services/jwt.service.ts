import { randomBytes } from "crypto";
import fs from "node:fs";
import path from "node:path";

let jwtSecret: Uint8Array | undefined;

/**
 * Relaxed defaults (no Secure cookie, self-generated JWT key) only when NODE_ENV says so
 * explicitly. A missing NODE_ENV counts as operation (PR-134, INV-COMPL-007, INV-COMPL-011).
 */
export function isDevelopmentOrTest(): boolean {
  return process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
}

/**
 * Resolves the JWT signing secret. If JWT_SECRET is set, uses that.
 * Otherwise, generates a random secret and persists it to data/jwt.key
 * so it survives restarts (but not container rebuilds without a volume).
 */
export function getJwtSecret(): Uint8Array {
  if (!jwtSecret) {
    const envSecret = process.env.JWT_SECRET;
    const strict = !isDevelopmentOrTest();
    if (envSecret) {
      // Reject a weak secret rather than signing sessions with it (F-API-105).
      // 32 chars ≈ the 256-bit strength HS256 assumes.
      if (strict && envSecret.length < 32) {
        throw new Error(
          "JWT_SECRET is too short: at least 32 characters are required unless NODE_ENV is development or test.",
        );
      }
      jwtSecret = new TextEncoder().encode(envSecret);
    } else if (strict) {
      // Never silently self-generate a signing key outside development/test — an operator
      // who did not set JWT_SECRET must fail loudly, not run on an ephemeral key (INV-COMPL-011).
      throw new Error(
        "JWT_SECRET environment variable is required unless NODE_ENV is development or test. " +
          "Set it to a random value of at least 32 characters.",
      );
    } else {
      const dbPath = process.env.DATABASE_PATH || "./data/invariants.db";
      const dataDir = path.dirname(dbPath);
      const keyPath = path.join(dataDir, "jwt.key");
      try {
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        if (fs.existsSync(keyPath)) {
          const stored = fs.readFileSync(keyPath, "utf-8").trim();
          jwtSecret = new TextEncoder().encode(stored);
        } else {
          const generated = randomBytes(32).toString("hex");
          fs.writeFileSync(keyPath, generated, { encoding: "utf-8", mode: 0o600 });
          console.warn(
            `[auth] WARNING: JWT_SECRET environment variable not set. Generated a random secret and saved it to ${keyPath}. ` +
              `If running in a stateless container (e.g. Cloud Run, Kubernetes) without persistent volume storage, ` +
              `restarts will invalidate all active user sessions. Set JWT_SECRET to prevent this.`,
          );
          jwtSecret = new TextEncoder().encode(generated);
        }
      } catch (err) {
        throw new Error(
          `JWT_SECRET environment variable is required and fallback generation failed: ${
            (err as Error).message
          }`,
          { cause: err },
        );
      }
    }
  }
  return jwtSecret;
}

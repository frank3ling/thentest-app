import { randomBytes } from "crypto";
import fs from "node:fs";
import path from "node:path";

let jwtSecret: Uint8Array | undefined;

/**
 * Resolves the JWT signing secret. If JWT_SECRET is set, uses that.
 * Otherwise, generates a random secret and persists it to data/jwt.key
 * so it survives restarts (but not container rebuilds without a volume).
 */
export function getJwtSecret(): Uint8Array {
  if (!jwtSecret) {
    const envSecret = process.env.JWT_SECRET;
    if (envSecret) {
      jwtSecret = new TextEncoder().encode(envSecret);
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
              `restarts will invalid all active user sessions. Set JWT_SECRET in production to prevent this.`,
          );
          jwtSecret = new TextEncoder().encode(generated);
        }
      } catch (err) {
        throw new Error(
          `JWT_SECRET environment variable is required and fallback generation failed: ${
            (err as Error).message
          }`,
        );
      }
    }
  }
  return jwtSecret;
}

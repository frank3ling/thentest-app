import fs from "node:fs";
import { jwtVerify, importSPKI } from "jose";

// Offline license validation (licensing.md, INV-GATE-002/003/004).
//
// The embedded public key below is a PLACEHOLDER generated for this implementation —
// no real Pro license has ever been issued (there is no license-signing pipeline yet).
// Its matching private key was never saved anywhere. Before the first real Pro sale,
// this constant MUST be replaced with the actual production public key, and the
// corresponding private key kept offline and out of version control (same handling as
// JWT_SECRET for sessions, but for a value that signs a paid product's licenses).
const EMBEDDED_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAQ6qblcYIl+z0l5cf0rNQijdgQT8TzWH9gXJrnmZM/g0=
-----END PUBLIC KEY-----`;

export interface LicenseStatus {
  tier: "free" | "pro";
  licensee?: string;
  expiresAt?: string;
  invalidLicensePresent?: boolean;
}

interface LicenseClaims {
  tier: "pro";
  licensee?: string;
}

// No "dom" lib in this project's tsconfig, so the global CryptoKey type isn't visible —
// infer whatever key type jose's importSPKI actually resolves to on this runtime instead.
type PublicKey = Awaited<ReturnType<typeof importSPKI>>;

let cachedPublicKey: PublicKey | null = null;
async function getPublicKey(): Promise<PublicKey> {
  if (!cachedPublicKey) {
    cachedPublicKey = await importSPKI(EMBEDDED_PUBLIC_KEY_PEM, "EdDSA");
  }
  return cachedPublicKey;
}

// Exported separately from getLicenseStatus() so tests can verify against a throwaway
// test keypair instead of ever needing a private key matching the embedded constant.
export async function verifyLicenseJwt(
  token: string,
  publicKey: PublicKey,
): Promise<LicenseStatus> {
  try {
    const { payload } = await jwtVerify<LicenseClaims>(token, publicKey);
    if (payload.tier !== "pro") {
      return { tier: "free", invalidLicensePresent: true };
    }
    return {
      tier: "pro",
      licensee: payload.licensee,
      expiresAt: payload.exp ? new Date(payload.exp * 1000).toISOString() : undefined,
    };
  } catch {
    // Invalid signature or expired (INV-GATE-003/004) — fall back to Free, but say so.
    return { tier: "free", invalidLicensePresent: true };
  }
}

export async function getLicenseStatus(): Promise<LicenseStatus> {
  const licensePath = process.env.LICENSE_FILE_PATH;
  if (!licensePath || !fs.existsSync(licensePath)) {
    return { tier: "free" };
  }

  let token: string;
  try {
    token = fs.readFileSync(licensePath, "utf-8").trim();
  } catch {
    return { tier: "free", invalidLicensePresent: true };
  }

  const publicKey = await getPublicKey();
  return verifyLicenseJwt(token, publicKey);
}

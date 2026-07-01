import * as jose from "jose";
import fs from "node:fs";
import path from "node:path";

// Embedded Public Keys for offline validation
const PUBLIC_KEYS: Record<string, string> = {
  "2026-key-1": `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAz51JFCfRlAzWceQBEG5o
ivcrTtRkpSDab1/SBxaPXDrtHFmaWpc8py4ZrgimnL1ZsZ7G3x4Hln80fArogeqX
dpdG09SDoQRewwZmAZqBF3Wf+tluvRcnLJmY1fnmC/NroBagdE7rGzrT7eThdPNL
aZZc6z6FpNoWiprt4W/qr11q8RxHg1lnKa+cbXE64FmhRjHQx2rIOlrWJQ7IvlZm
9hd636Y1RG9FXmLn2KdQCE2YW2dOeNcd5egP74gox9FtezHSnOTBJgJoWAprJOtx
fBvJN/m+MWEO+9OnCQUvkPS2oLLieT51KaUSeIR21k94NmmAIdzYhJYfgOjrva4Y
hwIDAQAB
-----END PUBLIC KEY-----`,
};

export interface LicenseClaims {
  tier: "free" | "pro";
  customerName?: string;
  maxActiveInvariants?: number;
  maxProtocolsPerWindow?: number;
  expired?: boolean;
}

let cachedLicense: LicenseClaims =
  process.env.NODE_ENV === "test"
    ? {
        tier: "pro",
        maxActiveInvariants: Infinity,
        maxProtocolsPerWindow: Infinity,
      }
    : {
        tier: "free",
        maxActiveInvariants: 50,
        maxProtocolsPerWindow: 2000,
      };

export const licenseService = {
  /**
   * Loads and validates the license file from the environment-configured path.
   * Falls back silently to the Free tier if validation fails, or if the license is expired.
   */
  async loadLicense(): Promise<LicenseClaims> {
    // If in test environment and no explicit license file path is given, default to Pro to avoid breaking existing tests.
    if (process.env.NODE_ENV === "test" && !process.env.LICENSE_FILE_PATH) {
      cachedLicense = {
        tier: "pro",
        maxActiveInvariants: Infinity,
        maxProtocolsPerWindow: Infinity,
      };
      return cachedLicense;
    }

    const licensePath = process.env.LICENSE_FILE_PATH || "./data/license.jwt";
    const resolvedPath = path.resolve(licensePath);

    if (!fs.existsSync(resolvedPath)) {
      console.log(`[license] No license file found at ${resolvedPath}. Running on Free tier.`);
      cachedLicense = {
        tier: "free",
        maxActiveInvariants: 50,
        maxProtocolsPerWindow: 2000,
      };
      return cachedLicense;
    }

    try {
      const jwt = fs.readFileSync(resolvedPath, "utf-8").trim();
      const decodedHeader = jose.decodeProtectedHeader(jwt);
      const kid = decodedHeader.kid;

      if (!kid || !PUBLIC_KEYS[kid]) {
        console.warn(
          `[license] Invalid or missing kid "${kid}" in license header. Falling back to Free.`,
        );
        cachedLicense = {
          tier: "free",
          maxActiveInvariants: 50,
          maxProtocolsPerWindow: 2000,
        };
        return cachedLicense;
      }

      const publicKeyPem = PUBLIC_KEYS[kid];
      const publicKey = await jose.importSPKI(publicKeyPem, "RS256");

      const { payload } = await jose.jwtVerify(jwt, publicKey, {
        algorithms: ["RS256"],
      });

      const tier = payload.tier === "pro" ? "pro" : "free";

      cachedLicense = {
        tier,
        customerName: payload.customerName as string | undefined,
        maxActiveInvariants:
          typeof payload.maxActiveInvariants === "number" ? payload.maxActiveInvariants : Infinity,
        maxProtocolsPerWindow:
          typeof payload.maxProtocolsPerWindow === "number"
            ? payload.maxProtocolsPerWindow
            : Infinity,
      };

      console.log(
        `[license] Valid Pro license loaded for: ${cachedLicense.customerName || "Unknown"}`,
      );
      return cachedLicense;
    } catch (err: any) {
      if (err.code === "ERR_JWT_EXPIRED") {
        console.warn("[license] Pro license expired! Reverting to Free limits.");
        cachedLicense = {
          tier: "free",
          maxActiveInvariants: 50,
          maxProtocolsPerWindow: 2000,
          expired: true,
        };
        return cachedLicense;
      }

      console.warn(
        `[license] Failed to verify license file: ${err.message}. Falling back to Free.`,
      );
      cachedLicense = {
        tier: "free",
        maxActiveInvariants: 50,
        maxProtocolsPerWindow: 2000,
      };
      return cachedLicense;
    }
  },

  /**
   * Set custom public keys (primarily for testing and mock verification).
   */
  setTestPublicKey(kid: string, pem: string) {
    PUBLIC_KEYS[kid] = pem;
  },

  /**
   * Reset cached license to defaults.
   */
  resetCache() {
    cachedLicense = {
      tier: "free",
      maxActiveInvariants: 50,
      maxProtocolsPerWindow: 2000,
    };
  },

  getLicense(): LicenseClaims {
    return cachedLicense;
  },

  getMaxActiveInvariants(): number {
    return cachedLicense.maxActiveInvariants ?? 50;
  },

  getMaxProtocolsPerWindow(): number {
    return cachedLicense.maxProtocolsPerWindow ?? 2000;
  },

  isFeatureAllowed(_feature: string): boolean {
    // Pro license unlocks all premium features
    return cachedLicense.tier === "pro";
  },
};

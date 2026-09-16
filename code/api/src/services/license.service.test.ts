import { describe, it, expect, afterEach } from "vitest";
import { SignJWT, generateKeyPair } from "jose";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { verifyLicenseJwt, getLicenseStatus } from "./license.service.js";

// Throwaway keypair for these tests only — never the embedded production key, so a
// test JWT signed here can never be mistaken for (or accidentally validate against)
// a real license.
async function testKeyPair() {
  return generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
}

async function signTestLicense(privateKey: unknown, claims: Record<string, unknown>) {
  let jwt = new SignJWT(claims).setProtectedHeader({ alg: "EdDSA" });
  if (claims.exp === undefined) jwt = jwt.setExpirationTime("1h");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return jwt.sign(privateKey as any);
}

describe("verifyLicenseJwt (INV-GATE-002, INV-GATE-003)", () => {
  it("returns pro tier for a validly signed, unexpired license", async () => {
    const { publicKey, privateKey } = await testKeyPair();
    const token = await signTestLicense(privateKey, { tier: "pro", licensee: "Muster GmbH" });

    const status = await verifyLicenseJwt(token, publicKey);
    expect(status.tier).toBe("pro");
    expect(status.licensee).toBe("Muster GmbH");
    expect(status.expiresAt).toBeDefined();
  });

  it("degrades to free with a flag when the signature doesn't match (INV-GATE-003)", async () => {
    const { privateKey } = await testKeyPair();
    const { publicKey: wrongPublicKey } = await testKeyPair();
    const token = await signTestLicense(privateKey, { tier: "pro" });

    const status = await verifyLicenseJwt(token, wrongPublicKey);
    expect(status.tier).toBe("free");
    expect(status.invalidLicensePresent).toBe(true);
  });

  it("degrades to free with a flag when the license is expired (INV-GATE-004)", async () => {
    const { publicKey, privateKey } = await testKeyPair();
    const token = await signTestLicense(privateKey, {
      tier: "pro",
      exp: Math.floor(Date.now() / 1000) - 60,
    });

    const status = await verifyLicenseJwt(token, publicKey);
    expect(status.tier).toBe("free");
    expect(status.invalidLicensePresent).toBe(true);
  });

  it("degrades to free without a flag when tier claim isn't pro", async () => {
    const { publicKey, privateKey } = await testKeyPair();
    const token = await signTestLicense(privateKey, { tier: "free" });

    const status = await verifyLicenseJwt(token, publicKey);
    expect(status.tier).toBe("free");
  });
});

describe("getLicenseStatus (INV-GATE-002, file provisioning)", () => {
  const originalEnv = process.env.LICENSE_FILE_PATH;
  let tmpFile: string | null = null;

  afterEach(() => {
    if (tmpFile && fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    tmpFile = null;
    if (originalEnv === undefined) delete process.env.LICENSE_FILE_PATH;
    else process.env.LICENSE_FILE_PATH = originalEnv;
  });

  it("returns free tier when LICENSE_FILE_PATH is unset", async () => {
    delete process.env.LICENSE_FILE_PATH;
    const status = await getLicenseStatus();
    expect(status.tier).toBe("free");
    expect(status.invalidLicensePresent).toBeUndefined();
  });

  it("returns free tier when the configured file doesn't exist", async () => {
    process.env.LICENSE_FILE_PATH = path.join(os.tmpdir(), "does-not-exist-license.jwt");
    const status = await getLicenseStatus();
    expect(status.tier).toBe("free");
  });
});

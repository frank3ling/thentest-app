import { describe, it, expect } from "vitest";
import { createHash } from "crypto";
import { generateToken, hashToken } from "./auth.utils.js";

// PR-124, Vorschlag 9 — one place for opaque tokens (invites, resets, system tokens)
// and their SHA-256 hash (INV-AUTH-008: only the hash is stored).
describe("token helpers (PR-124)", () => {
  it("hashToken is the hex SHA-256 of the value", () => {
    expect(hashToken("abc")).toBe(createHash("sha256").update("abc").digest("hex"));
  });

  it("generateToken returns 32 random bytes as hex plus their hash", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a.token).toMatch(/^[0-9a-f]{64}$/);
    expect(a.tokenHash).toBe(hashToken(a.token));
    expect(a.token).not.toBe(b.token);
  });
});

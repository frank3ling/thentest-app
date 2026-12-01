import { describe, it, expect } from "vitest";
import { createHash, randomUUID } from "crypto";
import { generateToken, hashToken, verifySystemToken } from "./auth.utils.js";
import { db } from "../persistence/db.js";
import { systemTokens } from "../persistence/tables.js";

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

// F-API-181: pins the current behaviour before verifySystemToken is split up.
describe("verifySystemToken", () => {
  async function insertToken(fields: Partial<typeof systemTokens.$inferInsert> = {}) {
    const { token, tokenHash } = generateToken();
    const id = randomUUID();
    await db.insert(systemTokens).values({
      id,
      name: `verify-${id}`,
      tokenHash,
      tokenSuffix: token.slice(-6),
      createdBy: "[deleted]",
      createdAt: new Date().toISOString(),
      ...fields,
    });
    return { id, token };
  }

  it("accepts a valid token and returns its id and name", async () => {
    const { id, token } = await insertToken();
    await expect(verifySystemToken(token)).resolves.toEqual({ id, name: `verify-${id}` });
  });

  it("rejects a revoked token as invalid, not as revoked (no enumeration)", async () => {
    const { token } = await insertToken({ revokedAt: new Date().toISOString() });
    await expect(verifySystemToken(token)).rejects.toMatchObject({
      message: "Invalid token",
      statusCode: 401,
    });
  });

  it("rejects an expired token with its own message", async () => {
    const { token } = await insertToken({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    await expect(verifySystemToken(token)).rejects.toMatchObject({
      message: "Token expired",
      statusCode: 401,
    });
  });

  it("rejects an unknown token", async () => {
    await expect(verifySystemToken("nope")).rejects.toMatchObject({ message: "Invalid token" });
  });
});

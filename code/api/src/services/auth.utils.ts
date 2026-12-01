import { createHash, randomBytes } from "crypto";
import { userRepository } from "../repositories/user.repository.js";
import { AppError } from "../errors.js";

/** Hex SHA-256 of a token value — only this is stored (INV-AUTH-008). */
export function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** A fresh opaque token (32 random bytes, hex) and its hash, for invites, resets and system tokens. */
export function generateToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("hex");
  return { token, tokenHash: hashToken(token) };
}

/**
 * Verifies a bearer system token against database records, checking expiry, revocation,
 * and whether the creator account has been locked.
 * Throws AppError 401 if invalid.
 *
 * PR-104 (INV-AUTH-014/015): a token that doesn't match the current hash might still be
 * valid as the *previous* secret of a rotated identity, until its own grace-period expiry.
 */
export async function verifySystemToken(tokenValue: string): Promise<{ id: string; name: string }> {
  const tokenHash = hashToken(tokenValue);
  let token = await userRepository.findSystemTokenByHash(tokenHash);

  if (!token) {
    token = await userRepository.findSystemTokenByPreviousHash(tokenHash);
    if (token) {
      if (!token.previousExpiresAt || new Date(token.previousExpiresAt) < new Date()) {
        // Grace period over — the old secret no longer authenticates (INV-AUTH-015).
        throw new AppError("Invalid token", 401);
      }
    }
  }

  if (!token) {
    throw new AppError("Invalid token", 401);
  }

  if (token.revokedAt) {
    throw new AppError("Invalid token", 401); // Mask revoked as invalid to prevent enumeration
  }

  // Expiry applies to both secrets — the grace period never outlives the token (F-API-174).
  if (token.expiresAt && new Date(token.expiresAt) < new Date()) {
    throw new AppError("Token expired", 401);
  }

  if (token.createdBy !== "[deleted]") {
    const creator = await userRepository.findById(token.createdBy);
    if (!creator || creator.status === "locked") {
      throw new AppError("Token creator is locked", 401);
    }
  }

  await userRepository.touchSystemTokenLastUsedAt(token.id, new Date().toISOString());

  return { id: token.id, name: token.name };
}

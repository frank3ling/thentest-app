import { createHash, randomBytes } from "crypto";
import * as argon2 from "argon2";
import { userRepository } from "../repositories/user.repository.js";
import { AppError } from "../errors.js";

// Argon2id with a fresh 32-byte salt per hash (INV-COMPL-006). node-argon2 ≥0.4x has no
// saltLength option and defaults to 16 bytes, so the salt is generated here; memory and
// iterations keep the library defaults (64 MiB, t=3), well above the spec minimum (F-API-156).
// Seeds use it too, so dev data carries the same hashes as production (F-API-182).
export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id, salt: randomBytes(32) });
}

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
  const token = await findBySecret(hashToken(tokenValue));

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

  await assertCreatorActive(token.createdBy);

  await userRepository.touchSystemTokenLastUsedAt(token.id, new Date().toISOString());

  return { id: token.id, name: token.name };
}

/** The token whose current secret, or previous secret still in its grace period, has this hash. */
async function findBySecret(tokenHash: string) {
  const current = await userRepository.findSystemTokenByHash(tokenHash);
  if (current) return current;

  const rotated = await userRepository.findSystemTokenByPreviousHash(tokenHash);
  if (rotated && (!rotated.previousExpiresAt || new Date(rotated.previousExpiresAt) < new Date())) {
    // Grace period over — the old secret no longer authenticates (INV-AUTH-015).
    throw new AppError("Invalid token", 401);
  }
  return rotated;
}

async function assertCreatorActive(createdBy: string): Promise<void> {
  if (createdBy === "[deleted]") return;
  const creator = await userRepository.findById(createdBy);
  if (!creator || creator.status === "locked") {
    throw new AppError("Token creator is locked", 401);
  }
}

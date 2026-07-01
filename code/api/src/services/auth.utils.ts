import { createHash } from "crypto";
import { userRepository } from "../repositories/user.repository.js";
import { AppError } from "../errors.js";

/**
 * Verifies a bearer system token against database records, checking expiry, revocation,
 * and whether the creator account has been locked.
 * Throws AppError 401 if invalid.
 */
export async function verifySystemToken(tokenValue: string): Promise<{ id: string; name: string }> {
  const tokenHash = createHash("sha256").update(tokenValue).digest("hex");
  const token = await userRepository.findSystemTokenByHash(tokenHash);

  if (!token) {
    throw new AppError("Invalid token", 401);
  }

  if (token.revokedAt) {
    throw new AppError("Invalid token", 401); // Mask revoked as invalid to prevent enumeration
  }

  if (token.expiresAt && new Date(token.expiresAt) < new Date()) {
    throw new AppError("Token expired", 401);
  }

  if (token.createdBy !== "[deleted]") {
    const creator = await userRepository.findById(token.createdBy);
    if (!creator || creator.status === "locked") {
      throw new AppError("Token creator is locked", 401);
    }
  }

  return { id: token.id, name: token.name };
}

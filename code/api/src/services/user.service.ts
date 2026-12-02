import { userRepository } from "../repositories/user.repository.js";
import { invariantRepository } from "../repositories/invariant.repository.js";
import { protocolRepository } from "../repositories/protocol.repository.js";
import { events } from "../events.js";
import { db } from "../persistence/db.js";
import { randomUUID } from "crypto";
import { generateToken } from "./auth.utils.js";
import { AppError } from "../errors.js";
import type { TxClient } from "../persistence/db.js";
import type { AuthContext } from "../middleware/auth.middleware.js";

// PR-104 (Offene Frage 2, entschieden 2026-09-17): fest, nicht pro Rotation konfigurierbar.
const TOKEN_ROTATION_GRACE_PERIOD_DAYS = 7;

/**
 * Hard-deletes a user and anonymizes every reference to it (INV-AUTH-006).
 * Shared by the admin delete and the ADMIN_RESET bootstrap so the steps cannot
 * drift apart again (F-API-167). Runs inside the caller's transaction.
 */
export async function purgeUser(id: string, email: string, tx: TxClient): Promise<void> {
  await invariantRepository.anonymizeCreatedBy(id, tx);
  await invariantRepository.anonymizeUpdatedBy(id, tx);
  await protocolRepository.anonymizeCreatedBy(id, tx);
  await userRepository.anonymizeSystemTokensCreatedBy(id, tx);
  await userRepository.anonymizeInvitesCreatedBy(id, tx);
  await userRepository.anonymizeInvitesForEmail(email, tx);
  // Explicit, not via ON DELETE CASCADE: the migrated schema has no foreign key here (F-API-173/178).
  await userRepository.deletePasswordResetsForUser(id, tx);
  await userRepository.deleteUser(id, tx);
}

export const userService = {
  listUsers() {
    return userRepository.listUsers();
  },

  async createInvite(email: string, auth: AuthContext) {
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      throw new AppError("Email already registered", 409);
    }

    const { token, tokenHash } = generateToken();
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const id = randomUUID();

    await db.transaction(async (tx) => {
      await userRepository.invalidatePendingInvites(email, now, tx);

      await userRepository.createInvite(
        {
          id,
          email,
          tokenHash,
          createdBy: auth.userId,
          expiresAt,
          createdAt: now,
        },
        tx,
      );

      await events.emit("user:invited", { tx, auth, record: { id, email } });
    });

    return { id, email, token, expiresAt };
  },

  async createToken(name: string, expiresInDays: number | undefined, auth: AuthContext) {
    const { token: tokenValue, tokenHash } = generateToken();
    const tokenSuffix = tokenValue.slice(-6);
    const now = new Date().toISOString();
    const id = randomUUID();
    const expiresAt = expiresInDays
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

    await db.transaction(async (tx) => {
      await userRepository.createSystemToken(
        {
          id,
          name,
          tokenHash,
          tokenSuffix,
          createdBy: auth.userId,
          expiresAt,
          createdAt: now,
        },
        tx,
      );

      await events.emit("token:created", {
        tx,
        auth,
        record: { id, name, expiresIn: expiresInDays ?? null },
      });
    });

    return { id, name, token: tokenValue, expiresAt };
  },

  listTokens() {
    return userRepository.listSystemTokens();
  },

  async revokeToken(id: string, auth: AuthContext) {
    const token = await userRepository.findSystemTokenById(id);
    if (!token) {
      throw new AppError("Token not found", 404);
    }

    await db.transaction(async (tx) => {
      await userRepository.revokeSystemToken(id, new Date().toISOString(), tx);
      await events.emit("token:revoked", { tx, auth, record: { id: token.id, name: token.name } });
    });
  },

  async rotateToken(id: string, auth: AuthContext) {
    const existing = await userRepository.findSystemTokenById(id);
    if (!existing) {
      throw new AppError("Token not found", 404);
    }
    if (existing.revokedAt) {
      throw new AppError("Cannot rotate a revoked token", 409);
    }

    const { token: newTokenValue, tokenHash: newTokenHash } = generateToken();
    const newTokenSuffix = newTokenValue.slice(-6);
    const previousExpiresAt = new Date(
      Date.now() + TOKEN_ROTATION_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();

    await db.transaction(async (tx) => {
      await userRepository.rotateSystemToken(
        id,
        {
          tokenHash: newTokenHash,
          tokenSuffix: newTokenSuffix,
          previousTokenHash: existing.tokenHash,
          previousTokenSuffix: existing.tokenSuffix,
          previousExpiresAt,
        },
        tx,
      );
      await events.emit("token:rotated", {
        tx,
        auth,
        record: { id: existing.id, name: existing.name },
      });
    });

    return { id: existing.id, name: existing.name, token: newTokenValue, previousExpiresAt };
  },

  async createPasswordReset(userId: string, auth: AuthContext) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError("User not found", 404);
    }
    // INV-AUTH-007 / REQ-AUTH-025 (PR-133): a reset link would let any admin take over the
    // initial admin's account. The initial admin changes their password in the profile;
    // a forgotten password is recovered via ADMIN_RESET.
    if (user.isInitialAdmin) {
      throw new AppError("Cannot reset initial admin", 409);
    }

    const { token: tokenValue, tokenHash } = generateToken();
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 min TTL

    await db.transaction(async (tx) => {
      await userRepository.invalidatePendingResets(user.id, now, tx);

      await userRepository.createPasswordReset(
        {
          id: randomUUID(),
          userId: user.id,
          tokenHash,
          expiresAt,
          createdAt: now,
        },
        tx,
      );

      await events.emit("user:password-reset-requested", {
        tx,
        auth,
        record: { id: user.id, email: user.email },
      });
    });

    return { token: tokenValue, expiresAt, email: user.email };
  },

  async lockUser(id: string, auth: AuthContext) {
    const user = await userRepository.findById(id);
    if (!user) {
      throw new AppError("User not found", 404);
    }
    if (user.id === auth.userId) {
      throw new AppError("Cannot lock own account", 409);
    }
    if (user.isInitialAdmin) {
      throw new AppError("Cannot lock initial admin", 409);
    }

    await db.transaction(async (tx) => {
      await userRepository.updateUser(id, { status: "locked", lockedUntil: null }, tx);
      // Locking ends every session for good, not just while locked (F-API-172, INV-AUTH-005).
      await userRepository.bumpSessionVersion(id, tx);
      await events.emit("user:locked", { tx, auth, record: { id: user.id, email: user.email } });
    });
  },

  async unlockUser(id: string, auth: AuthContext) {
    const user = await userRepository.findById(id);
    if (!user) {
      throw new AppError("User not found", 404);
    }

    await db.transaction(async (tx) => {
      await userRepository.updateUser(
        id,
        { status: "active", failedLoginAttempts: 0, lockedUntil: null },
        tx,
      );
      await events.emit("user:unlocked", { tx, auth, record: { id: user.id, email: user.email } });
    });
  },

  async logoutAllSessions(id: string, auth: AuthContext) {
    const user = await userRepository.findById(id);
    if (!user) {
      throw new AppError("User not found", 404);
    }

    await db.transaction(async (tx) => {
      // Bump session version so every previously issued session JWT is rejected
      // on its next request (F-API-098).
      await userRepository.bumpSessionVersion(id, tx);
      await events.emit("user:sessions-revoked", {
        tx,
        auth,
        record: { id: user.id, email: user.email },
      });
    });
  },

  async deleteUser(id: string, auth: AuthContext) {
    const user = await userRepository.findById(id);
    if (!user) {
      throw new AppError("User not found", 404);
    }
    if (user.isInitialAdmin) {
      throw new AppError("Cannot delete initial admin", 409);
    }
    if (user.id === auth.userId) {
      throw new AppError("Cannot delete own account", 409);
    }

    await db.transaction(async (tx) => {
      await purgeUser(id, user.email, tx);

      await events.emit("user:deleted", { tx, auth, record: { id: user.id, email: user.email } });
    });
  },
};

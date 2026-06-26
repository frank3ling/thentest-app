import { userRepository } from "../repositories/user.repository.js";
import { invariantRepository } from "../repositories/invariant.repository.js";
import { protocolRepository } from "../repositories/protocol.repository.js";
import { auditService } from "./audit.service.js";
import { db } from "../persistence/db.js";
import { randomUUID, randomBytes, createHash } from "crypto";
import { eq, and, isNull } from "drizzle-orm";
import { invites, passwordResets } from "../persistence/tables.js";

export const userService = {
  listUsers() {
    return userRepository.listUsers();
  },

  async createInvite(email: string, auth: { userId: string; type: string; source: string }) {
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      const error = new Error("Email already registered") as any;
      error.statusCode = 409;
      throw error;
    }

    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const id = randomUUID();

    await db.transaction(async (tx) => {
      await tx
        .update(invites)
        .set({ usedAt: now })
        .where(and(eq(invites.email, email), isNull(invites.usedAt)));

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

      await auditService.logEvent(tx, auth, "user.invited", id, email);
    });

    return { id, email, token, expiresAt };
  },

  async createToken(
    name: string,
    expiresInDays: number | undefined,
    auth: { userId: string; type: string; source: string },
  ) {
    const tokenValue = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(tokenValue).digest("hex");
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

      await auditService.logEvent(tx, auth, "token.created", id, name, {
        expiresIn: expiresInDays ?? null,
      });
    });

    return { id, name, token: tokenValue, expiresAt };
  },

  listTokens() {
    return userRepository.listSystemTokens();
  },

  async revokeToken(id: string, auth: { userId: string; type: string; source: string }) {
    const token = await userRepository.findSystemTokenById(id);
    if (!token) {
      const error = new Error("Token not found") as any;
      error.statusCode = 404;
      throw error;
    }

    await db.transaction(async (tx) => {
      await userRepository.revokeSystemToken(id, new Date().toISOString(), tx);
      await auditService.logEvent(tx, auth, "token.revoked", token.id, token.name);
    });
  },

  async createPasswordReset(
    userId: string,
    auth: { userId: string; type: string; source: string; ipAddress?: string | null },
  ) {
    const user = await userRepository.findById(userId);
    if (!user) {
      const error = new Error("User not found") as any;
      error.statusCode = 404;
      throw error;
    }

    const tokenValue = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(tokenValue).digest("hex");
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 min TTL

    await db.transaction(async (tx) => {
      await tx
        .update(passwordResets)
        .set({ usedAt: now })
        .where(and(eq(passwordResets.userId, user.id), isNull(passwordResets.usedAt)));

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

      await auditService.logEvent(tx, auth, "user.password-reset-requested", user.id, user.email);
    });

    return { token: tokenValue, expiresAt, email: user.email };
  },

  async lockUser(id: string, auth: { userId: string; type: string; source: string }) {
    const user = await userRepository.findById(id);
    if (!user) {
      const error = new Error("User not found") as any;
      error.statusCode = 404;
      throw error;
    }
    if (user.id === auth.userId) {
      const error = new Error("Cannot lock own account") as any;
      error.statusCode = 409;
      throw error;
    }
    if (user.isInitialAdmin) {
      const error = new Error("Cannot lock initial admin") as any;
      error.statusCode = 409;
      throw error;
    }

    await db.transaction(async (tx) => {
      await userRepository.updateUser(id, { status: "locked", lockedUntil: null }, tx);
      await auditService.logEvent(tx, auth, "user.locked", user.id, user.email);
    });
  },

  async unlockUser(id: string, auth: { userId: string; type: string; source: string }) {
    const user = await userRepository.findById(id);
    if (!user) {
      const error = new Error("User not found") as any;
      error.statusCode = 404;
      throw error;
    }

    await db.transaction(async (tx) => {
      await userRepository.updateUser(
        id,
        { status: "active", failedLoginAttempts: 0, lockedUntil: null },
        tx,
      );
      await auditService.logEvent(tx, auth, "user.unlocked", user.id, user.email);
    });
  },

  async deleteUser(id: string, auth: { userId: string; type: string; source: string }) {
    const user = await userRepository.findById(id);
    if (!user) {
      const error = new Error("User not found") as any;
      error.statusCode = 404;
      throw error;
    }
    if (user.isInitialAdmin) {
      const error = new Error("Cannot delete initial admin") as any;
      error.statusCode = 409;
      throw error;
    }
    if (user.id === auth.userId) {
      const error = new Error("Cannot delete own account") as any;
      error.statusCode = 409;
      throw error;
    }

    await db.transaction(async (tx) => {
      await invariantRepository.anonymizeCreatedBy(id, tx);
      await invariantRepository.anonymizeUpdatedBy(id, tx);
      await protocolRepository.anonymizeCreatedBy(id, tx);
      await userRepository.anonymizeSystemTokensCreatedBy(id, tx);
      await userRepository.anonymizeInvitesCreatedBy(id, tx);
      await userRepository.deleteUser(id, tx);

      await auditService.logEvent(tx, auth, "user.deleted", user.id, user.email);
    });
  },
};

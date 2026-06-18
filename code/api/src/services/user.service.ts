import { userRepository } from "../repositories/user.repository.js";
import { invariantRepository } from "../repositories/invariant.repository.js";
import { protocolRepository } from "../repositories/protocol.repository.js";
import { auditService } from "./audit.service.js";
import { db } from "../db.js";
import { randomUUID, randomBytes, createHash } from "crypto";
import { eq, and, isNull } from "drizzle-orm";
import { invites, passwordResets } from "../schema.js";

export const userService = {
  listUsers() {
    return userRepository.listUsers();
  },

  async createInvite(email: string, auth: { userId: string; type: string; source: string }) {
    const existing = userRepository.findByEmail(email);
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

    db.transaction((tx) => {
      tx.update(invites)
        .set({ usedAt: now })
        .where(and(eq(invites.email, email), isNull(invites.usedAt)))
        .run();

      userRepository.createInvite(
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

      auditService.logEvent(tx, auth, "user.invited", id, email);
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

    db.transaction((tx) => {
      userRepository.createSystemToken(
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

      auditService.logEvent(tx, auth, "token.created", id, name, {
        expiresIn: expiresInDays ?? null,
      });
    });

    return { id, name, token: tokenValue, expiresAt };
  },

  listTokens() {
    return userRepository.listSystemTokens();
  },

  async revokeToken(id: string, auth: { userId: string; type: string; source: string }) {
    const token = userRepository.findSystemTokenById(id);
    if (!token) {
      const error = new Error("Token not found") as any;
      error.statusCode = 404;
      throw error;
    }

    db.transaction((tx) => {
      userRepository.revokeSystemToken(id, new Date().toISOString(), tx);
      auditService.logEvent(tx, auth, "token.revoked", token.id, token.name);
    });
  },

  async createPasswordReset(
    userId: string,
    auth: { userId: string; type: string; source: string; ipAddress?: string | null },
  ) {
    const user = userRepository.findById(userId);
    if (!user) {
      const error = new Error("User not found") as any;
      error.statusCode = 404;
      throw error;
    }

    const tokenValue = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(tokenValue).digest("hex");
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 min TTL

    db.transaction((tx) => {
      tx.update(passwordResets)
        .set({ usedAt: now })
        .where(and(eq(passwordResets.userId, user.id), isNull(passwordResets.usedAt)))
        .run();

      userRepository.createPasswordReset(
        {
          id: randomUUID(),
          userId: user.id,
          tokenHash,
          expiresAt,
          createdAt: now,
        },
        tx,
      );

      auditService.logEvent(tx, auth, "user.password-reset-requested", user.id, user.email);
    });

    return { token: tokenValue, expiresAt, email: user.email };
  },

  async lockUser(id: string, auth: { userId: string; type: string; source: string }) {
    const user = userRepository.findById(id);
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

    db.transaction((tx) => {
      userRepository.updateUser(id, { status: "locked", lockedUntil: null }, tx);
      auditService.logEvent(tx, auth, "user.locked", user.id, user.email);
    });
  },

  async unlockUser(id: string, auth: { userId: string; type: string; source: string }) {
    const user = userRepository.findById(id);
    if (!user) {
      const error = new Error("User not found") as any;
      error.statusCode = 404;
      throw error;
    }

    db.transaction((tx) => {
      userRepository.updateUser(
        id,
        { status: "active", failedLoginAttempts: 0, lockedUntil: null },
        tx,
      );
      auditService.logEvent(tx, auth, "user.unlocked", user.id, user.email);
    });
  },

  async deleteUser(id: string, auth: { userId: string; type: string; source: string }) {
    const user = userRepository.findById(id);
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

    db.transaction((tx) => {
      invariantRepository.anonymizeCreatedBy(id, tx);
      invariantRepository.anonymizeUpdatedBy(id, tx);
      protocolRepository.anonymizeCreatedBy(id, tx);
      userRepository.anonymizeSystemTokensCreatedBy(id, tx);
      userRepository.anonymizeInvitesCreatedBy(id, tx);
      userRepository.deleteUser(id, tx);

      auditService.logEvent(tx, auth, "user.deleted", user.id, user.email);
    });
  },


};

import { userRepository } from "../repositories/user.repository.js";
import * as argon2 from "argon2";
import { SignJWT } from "jose";
import { getJwtSecret } from "./jwt.service.js";
import { createHash, randomUUID } from "crypto";
import { db } from "../persistence/db.js";
import { auditService } from "./audit.service.js";

const DUMMY_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHRzb21lc2FsdA$dummyhashvaluefortimingnormalization";

export const authService = {
  async login(email: string, password: string) {
    const user = await userRepository.findByEmail(email);

    if (!user) {
      // Constant-time: run argon2 verify against dummy hash to prevent timing enumeration (INV-AUTH-010)
      await argon2.verify(DUMMY_HASH, password).catch(() => {});
      throw new Error("Invalid credentials");
    }

    const isLocked = user.status === "locked";
    const lockActive = isLocked && (!user.lockedUntil || new Date(user.lockedUntil) > new Date());

    if (lockActive) {
      // Timing normalization: verify password even if locked
      await argon2.verify(user.passwordHash, password).catch(() => {});

      if (!user.lockedUntil) {
        throw new Error("Account locked by administrator");
      }
      const remaining = Math.ceil((new Date(user.lockedUntil).getTime() - Date.now()) / 1000);
      const error = new Error("Account locked") as any;
      error.retryAfter = remaining;
      throw error;
    }

    const valid = await argon2.verify(user.passwordHash, password);
    if (!valid) {
      const now = Date.now();
      const windowStart = user.failedLoginWindowStart
        ? new Date(user.failedLoginWindowStart).getTime()
        : 0;
      const windowExpired = now - windowStart > 15 * 60 * 1000;
      const attempts = windowExpired ? 1 : user.failedLoginAttempts + 1;
      const updates: Record<string, any> = {
        failedLoginAttempts: attempts,
        failedLoginWindowStart: windowExpired
          ? new Date(now).toISOString()
          : user.failedLoginWindowStart,
      };
      if (attempts >= 10) {
        updates.status = "locked";
        updates.lockedUntil = new Date(now + 15 * 60 * 1000).toISOString();
      }
      await userRepository.updateUser(user.id, updates);
      throw new Error("Invalid credentials");
    }

    // Success — reset attempts, set lastLogin, reset lock if it was expired
    await userRepository.updateUser(user.id, {
      status: "active",
      failedLoginAttempts: 0,
      failedLoginWindowStart: null,
      lockedUntil: null,
      lastLoginAt: new Date().toISOString(),
    });

    const secret = getJwtSecret();
    const token = await new SignJWT({ sub: user.id, role: user.role, type: "session" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("7d")
      .sign(secret);

    return {
      user: { id: user.id, email: user.email, role: user.role },
      token,
    };
  },

  async getInvite(token: string) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const invite = await userRepository.findInviteByHash(tokenHash);

    if (!invite) {
      throw new Error("Invalid invite");
    }
    if (invite.usedAt) {
      throw new Error("Invite already used");
    }
    if (new Date(invite.expiresAt) < new Date()) {
      throw new Error("Invite expired");
    }

    return {
      email: invite.email,
      isBootstrap: invite.createdBy === "system",
    };
  },

  async redeemInvite(token: string, password: string, emailOverride?: string) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const invite = await userRepository.findInviteByHash(tokenHash);

    if (!invite) {
      throw new Error("Invalid invite");
    }
    if (invite.usedAt) {
      throw new Error("Invite already used");
    }
    if (new Date(invite.expiresAt) < new Date()) {
      throw new Error("Invite expired");
    }

    const isBootstrap = invite.createdBy === "system";
    let targetEmail = invite.email;
    if (isBootstrap && emailOverride) {
      targetEmail = emailOverride;
    }

    const existing = await userRepository.findByEmail(targetEmail);
    if (existing) {
      const error = new Error("Email already registered") as any;
      error.statusCode = 409;
      throw error;
    }

    const passwordHash = await argon2.hash(password);
    const userId = randomUUID();
    const now = new Date().toISOString();

    const rolesEnabled = process.env.ROLES_ENABLED === "true";
    const role = isBootstrap || !rolesEnabled ? "admin" : "user";

    await db.transaction(async (tx) => {
      await userRepository.createUser(
        {
          id: userId,
          email: targetEmail,
          passwordHash,
          role,
          isInitialAdmin: isBootstrap,
          status: "active",
          failedLoginAttempts: 0,
          createdAt: now,
        },
        tx,
      );

      await userRepository.markInviteUsed(invite.id, now, tx);
    });

    return { id: userId, email: targetEmail, role };
  },

  async changePassword(userId: string, current: string, newPass: string, auth?: any) {
    const user = await userRepository.findById(userId);
    if (!user) {
      const error = new Error("User not found") as any;
      error.statusCode = 404;
      throw error;
    }

    const valid = await argon2.verify(user.passwordHash, current);
    if (!valid) {
      const error = new Error("Current password is incorrect") as any;
      error.statusCode = 401;
      throw error;
    }

    const passwordHash = await argon2.hash(newPass);
    await db.transaction(async (tx) => {
      await userRepository.updateUser(user.id, { passwordHash }, tx);
      if (auth) {
        await auditService.logEvent(tx, auth, "user.password-changed", user.id, user.email);
      }
    });
  },

  async redeemReset(token: string, password: string, ipAddress: string | null = null) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const reset = await userRepository.findResetByHash(tokenHash);

    if (!reset) {
      throw new Error("Invalid reset token");
    }
    if (reset.usedAt) {
      throw new Error("Reset token already used");
    }
    if (new Date(reset.expiresAt) < new Date()) {
      throw new Error("Reset token expired");
    }

    const user = await userRepository.findById(reset.userId);
    const email = user ? user.email : "unknown";

    const passwordHash = await argon2.hash(password);
    const now = new Date().toISOString();

    await db.transaction(async (tx) => {
      await userRepository.updateUser(reset.userId, { passwordHash }, tx);
      await userRepository.markResetUsed(reset.id, now, tx);

      const mockAuth = {
        userId: reset.userId,
        type: "session",
        source: "human",
        ipAddress,
      };
      await auditService.logEvent(
        tx,
        mockAuth,
        "user.password-reset-redeemed",
        reset.userId,
        email,
      );
    });
  },

  async getReset(token: string) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const reset = await userRepository.findResetByHash(tokenHash);

    if (!reset) {
      throw new Error("Invalid reset token");
    }
    if (reset.usedAt) {
      throw new Error("Reset token already used");
    }
    if (new Date(reset.expiresAt) < new Date()) {
      throw new Error("Reset token expired");
    }

    const user = await userRepository.findById(reset.userId);
    if (!user) {
      throw new Error("User not found");
    }

    return {
      email: user.email,
    };
  },
};

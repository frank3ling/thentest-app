import type { JWTPayload } from "jose";
import { userRepository } from "../repositories/user.repository.js";
import * as argon2 from "argon2";
import { SignJWT } from "jose";
import { getJwtSecret } from "./jwt.service.js";
import { randomUUID } from "crypto";
import { hashPassword, hashToken, isLockActive } from "./auth.utils.js";
import { db } from "../persistence/db.js";
import { events } from "../events.js";
import { AppError } from "../errors.js";
import type { AuthContext } from "../auth-context.js";

const DUMMY_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHRzb21lc2FsdA$dummyhashvaluefortimingnormalization";

export const authService = {
  /** Session check (GET /auth/me, REQ-UI-024): the public user fields, or null if gone. */
  async getCurrentUser(userId: string) {
    const user = await userRepository.findById(userId);
    return user ? { id: user.id, email: user.email, role: user.role } : null;
  },

  async login(email: string, password: string) {
    const user = await userRepository.findByEmail(email);

    if (!user) {
      // Constant-time: run argon2 verify against dummy hash to prevent timing enumeration (INV-AUTH-012)
      await argon2.verify(DUMMY_HASH, password).catch(() => {});
      throw new AppError("Invalid credentials", 401);
    }

    if (isLockActive(user)) {
      // Timing normalization: verify password even if locked
      await argon2.verify(user.passwordHash, password).catch(() => {});

      if (!user.lockedUntil) {
        throw new AppError("Account locked by administrator", 423);
      }
      const remaining = Math.ceil((new Date(user.lockedUntil).getTime() - Date.now()) / 1000);
      throw new AppError("Account locked", 423, remaining);
    }

    const valid = await argon2.verify(user.passwordHash, password);
    if (!valid) {
      const now = Date.now();
      const windowStart = user.failedLoginWindowStart
        ? new Date(user.failedLoginWindowStart).getTime()
        : 0;
      const windowExpired = now - windowStart > 15 * 60 * 1000;
      await userRepository.registerFailedLogin(user.id, {
        windowExpired,
        now: new Date(now).toISOString(),
        maxAttempts: 10,
        lockedUntil: new Date(now + 15 * 60 * 1000).toISOString(),
      });
      throw new AppError("Invalid credentials", 401);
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
    const token = await new SignJWT({
      sub: user.id,
      role: user.role,
      type: "session",
      sessionVersion: user.sessionVersion,
    })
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
    const tokenHash = hashToken(token);
    const invite = await userRepository.findInviteByHash(tokenHash);

    if (!invite) {
      throw new AppError("Invalid invite", 410);
    }
    if (invite.usedAt) {
      throw new AppError("Invite already used", 410);
    }
    if (new Date(invite.expiresAt) < new Date()) {
      throw new AppError("Invite expired", 410);
    }

    return {
      email: invite.email,
      isBootstrap: invite.createdBy === "system",
    };
  },

  async redeemInvite(token: string, password: string, emailOverride?: string) {
    const tokenHash = hashToken(token);
    const invite = await userRepository.findInviteByHash(tokenHash);

    if (!invite) {
      throw new AppError("Invalid invite", 410);
    }
    if (invite.usedAt) {
      throw new AppError("Invite already used", 410);
    }
    if (new Date(invite.expiresAt) < new Date()) {
      throw new AppError("Invite expired", 410);
    }

    const isBootstrap = invite.createdBy === "system";
    let targetEmail = invite.email;
    if (isBootstrap && emailOverride) {
      targetEmail = emailOverride;
    }

    const existing = await userRepository.findByEmail(targetEmail);
    if (existing) {
      throw new AppError("Email already registered", 409);
    }

    const passwordHash = await hashPassword(password);
    const userId = randomUUID();
    const now = new Date().toISOString();

    const rolesEnabled = process.env.ROLES_ENABLED === "true";
    const role = isBootstrap || !rolesEnabled ? "admin" : "user";

    await db.transaction(async (tx) => {
      // Claim the invite first: a concurrent redemption that lost the race rolls back here
      // instead of creating a second user (F-API-171, INV-AUTH-001/002).
      if (!(await userRepository.markInviteUsed(invite.id, now, tx))) {
        throw new AppError("Invite already used", 410);
      }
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
    });

    return { id: userId, email: targetEmail, role };
  },

  async changePassword(userId: string, current: string, newPass: string, auth?: AuthContext) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError("User not found", 404);
    }

    const valid = await argon2.verify(user.passwordHash, current);
    if (!valid) {
      throw new AppError("Current password is incorrect", 401);
    }

    const passwordHash = await hashPassword(newPass);
    await db.transaction(async (tx) => {
      await userRepository.updateUser(user.id, { passwordHash }, tx);
      // Invalidate all other active sessions after a password change (F-API-098).
      await userRepository.bumpSessionVersion(user.id, tx);
      if (auth) {
        await events.emit("user:password-changed", {
          tx,
          auth,
          record: { id: user.id, email: user.email },
        });
      }
    });
  },

  async redeemReset(token: string, password: string, ipAddress: string | null = null) {
    const tokenHash = hashToken(token);
    const reset = await userRepository.findResetByHash(tokenHash);

    if (!reset) {
      throw new AppError("Invalid reset token", 410);
    }
    if (reset.usedAt) {
      throw new AppError("Reset token already used", 410);
    }
    if (new Date(reset.expiresAt) < new Date()) {
      throw new AppError("Reset token expired", 410);
    }

    const user = await userRepository.findById(reset.userId);
    const email = user ? user.email : "unknown";

    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();

    await db.transaction(async (tx) => {
      await userRepository.updateUser(reset.userId, { passwordHash }, tx);
      await userRepository.markResetUsed(reset.id, now, tx);
      // Invalidate all active sessions after a password reset (F-API-098) — the
      // reset path is exactly the "I may be compromised" case.
      await userRepository.bumpSessionVersion(reset.userId, tx);

      const mockAuth = {
        userId: reset.userId,
        type: "session",
        source: "human",
        ipAddress,
      };
      await events.emit("user:password-reset-redeemed", {
        tx,
        auth: mockAuth,
        record: { id: reset.userId, email },
      });
    });
  },

  async getReset(token: string) {
    const tokenHash = hashToken(token);
    const reset = await userRepository.findResetByHash(tokenHash);

    if (!reset) {
      throw new AppError("Invalid reset token", 410);
    }
    if (reset.usedAt) {
      throw new AppError("Reset token already used", 410);
    }
    if (new Date(reset.expiresAt) < new Date()) {
      throw new AppError("Reset token expired", 410);
    }

    const user = await userRepository.findById(reset.userId);
    if (!user) {
      throw new AppError("User not found", 404);
    }

    return {
      email: user.email,
    };
  },
};

/** Checks the session claims against the user record; returns the error text or the current role. */
export async function checkSessionUser(
  payload: JWTPayload,
): Promise<{ error: string } | { role: "admin" | "user" }> {
  if (payload.type !== "session" || !payload.sub || !payload.role) {
    return { error: "Invalid session" };
  }

  // Check user is still active (immediate lock enforcement)
  const user = await userRepository.findById(payload.sub);
  if (!user || isLockActive(user)) {
    return { error: "Account locked" };
  }

  // Reject sessions issued before a password change/reset or admin logout-all
  // (F-API-098). Tokens minted before the bump carry an older sessionVersion.
  if ((payload.sessionVersion ?? 0) !== user.sessionVersion) {
    return { error: "Session invalidated" };
  }

  // Use the role from the DB record, not the (possibly stale) JWT claim, so
  // role changes take effect immediately rather than after token expiry (F-API-103).
  return { role: user.role as "admin" | "user" };
}

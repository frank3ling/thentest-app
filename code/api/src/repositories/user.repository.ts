import { db, type TxClient } from "../persistence/db.js";
import { users, invites, passwordResets, systemTokens } from "../persistence/tables.js";
import { eq, and, isNull, desc, asc, sql, inArray } from "drizzle-orm";

export const userRepository = {
  async findByEmail(email: string, tx: TxClient = db) {
    return (await tx.select().from(users).where(eq(users.email, email)).limit(1))[0];
  },

  async findById(id: string, tx: TxClient = db) {
    return (await tx.select().from(users).where(eq(users.id, id)).limit(1))[0];
  },

  async createUser(user: typeof users.$inferInsert, tx: TxClient = db) {
    await tx.insert(users).values(user);
  },

  async updateUser(id: string, values: Partial<typeof users.$inferInsert>, tx: TxClient = db) {
    await tx.update(users).set(values).where(eq(users.id, id));
  },

  /**
   * Atomically records a failed login. The counter increment and the lock
   * decision are evaluated against the DB's current value (not a stale read), so
   * concurrent attempts cannot under-count and slip past the lockout (F-API-110).
   * `windowExpired` derives from the caller's read and is benign near the boundary.
   */
  async registerFailedLogin(
    id: string,
    opts: { windowExpired: boolean; now: string; maxAttempts: number; lockedUntil: string },
    tx: TxClient = db,
  ) {
    if (opts.windowExpired) {
      await tx
        .update(users)
        .set({ failedLoginAttempts: 1, failedLoginWindowStart: opts.now })
        .where(eq(users.id, id));
      return;
    }
    await tx
      .update(users)
      .set({
        failedLoginAttempts: sql`${users.failedLoginAttempts} + 1`,
        status: sql`CASE WHEN ${users.failedLoginAttempts} + 1 >= ${opts.maxAttempts} THEN 'locked' ELSE ${users.status} END`,
        lockedUntil: sql`CASE WHEN ${users.failedLoginAttempts} + 1 >= ${opts.maxAttempts} THEN ${opts.lockedUntil} ELSE ${users.lockedUntil} END`,
      })
      .where(eq(users.id, id));
  },

  async deleteUser(id: string, tx: TxClient = db) {
    await tx.delete(users).where(eq(users.id, id));
  },

  /**
   * Atomically bump a user's session version, invalidating every previously
   * issued session JWT (F-API-098). Used on password change/reset and the admin
   * "log out everywhere" action. Returns the number of affected rows so callers
   * can distinguish "user not found" from "invalidated".
   */
  async bumpSessionVersion(id: string, tx: TxClient = db): Promise<number> {
    const result = await tx
      .update(users)
      .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(eq(users.id, id));
    return result.rowsAffected ?? (result as { rowCount?: number }).rowCount ?? 0;
  },

  /** Batch-resolve emails for a set of user IDs (display-name lookup, F-API-119). */
  async findEmailsByIds(ids: string[], tx: TxClient = db) {
    if (ids.length === 0) return [];
    return tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(inArray(users.id, ids));
  },

  /** Batch-resolve names for a set of system-token IDs (display-name lookup, F-API-119). */
  async findSystemTokenNamesByIds(ids: string[], tx: TxClient = db) {
    if (ids.length === 0) return [];
    return tx
      .select({ id: systemTokens.id, name: systemTokens.name })
      .from(systemTokens)
      .where(inArray(systemTokens.id, ids));
  },

  async listUsers(tx: TxClient = db) {
    return await tx
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        status: users.status,
        isInitialAdmin: users.isInitialAdmin,
        createdAt: users.createdAt,
        lastLoginAt: users.lastLoginAt,
      })
      .from(users)
      .orderBy(asc(users.email));
  },

  async countAdmins(tx: TxClient = db): Promise<number> {
    const results = await tx.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
    return results.length;
  },

  async countUsers(tx: TxClient = db): Promise<number> {
    const [row] = await tx.select({ n: sql<number>`count(*)` }).from(users);
    return Number(row?.n ?? 0);
  },

  async findInvitesByEmail(email: string, tx: TxClient = db) {
    return tx.select().from(invites).where(eq(invites.email, email));
  },

  async createInvite(invite: typeof invites.$inferInsert, tx: TxClient = db) {
    await tx.insert(invites).values(invite);
  },

  async findInviteByHash(tokenHash: string, tx: TxClient = db) {
    return (await tx.select().from(invites).where(eq(invites.tokenHash, tokenHash)).limit(1))[0];
  },

  /**
   * Mark an invite as used — only if it is still unused. Returns false when another
   * redemption got there first, so the caller can roll back (F-API-171, INV-AUTH-002).
   */
  async markInviteUsed(id: string, usedAt: string, tx: TxClient = db): Promise<boolean> {
    const result = await tx
      .update(invites)
      .set({ usedAt })
      .where(and(eq(invites.id, id), isNull(invites.usedAt)));
    return result.rowsAffected === 1;
  },

  async createPasswordReset(reset: typeof passwordResets.$inferInsert, tx: TxClient = db) {
    await tx.insert(passwordResets).values(reset);
  },

  async findResetByHash(tokenHash: string, tx: TxClient = db) {
    return (
      await tx.select().from(passwordResets).where(eq(passwordResets.tokenHash, tokenHash)).limit(1)
    )[0];
  },

  async markResetUsed(id: string, usedAt: string, tx: TxClient = db) {
    await tx.update(passwordResets).set({ usedAt }).where(eq(passwordResets.id, id));
  },

  // --- System Tokens ---
  async createSystemToken(token: typeof systemTokens.$inferInsert, tx: TxClient = db) {
    await tx.insert(systemTokens).values(token);
  },

  async listSystemTokens(tx: TxClient = db) {
    return await tx
      .select({
        id: systemTokens.id,
        name: systemTokens.name,
        tokenSuffix: systemTokens.tokenSuffix,
        createdBy: systemTokens.createdBy,
        expiresAt: systemTokens.expiresAt,
        revokedAt: systemTokens.revokedAt,
        createdAt: systemTokens.createdAt,
        lastUsedAt: systemTokens.lastUsedAt,
        previousTokenSuffix: systemTokens.previousTokenSuffix,
        previousExpiresAt: systemTokens.previousExpiresAt,
      })
      .from(systemTokens)
      .orderBy(desc(systemTokens.createdAt));
  },

  async findSystemTokenById(id: string, tx: TxClient = db) {
    return (await tx.select().from(systemTokens).where(eq(systemTokens.id, id)).limit(1))[0];
  },

  async revokeSystemToken(id: string, revokedAt: string, tx: TxClient = db) {
    await tx.update(systemTokens).set({ revokedAt }).where(eq(systemTokens.id, id));
  },

  // PR-104 (INV-AUTH-014/015): moves the current secret into the previous* slot (valid until
  // previousExpiresAt) and installs the new one as the current secret. Only one grace-period
  // slot ever exists — rotating again while already in a grace period drops whatever was in
  // "previous" before, so at most two secrets are ever valid at once.
  async rotateSystemToken(
    id: string,
    values: {
      tokenHash: string;
      tokenSuffix: string;
      previousTokenHash: string;
      previousTokenSuffix: string;
      previousExpiresAt: string;
    },
    tx: TxClient = db,
  ) {
    await tx.update(systemTokens).set(values).where(eq(systemTokens.id, id));
  },

  async touchSystemTokenLastUsedAt(id: string, lastUsedAt: string, tx: TxClient = db) {
    await tx.update(systemTokens).set({ lastUsedAt }).where(eq(systemTokens.id, id));
  },

  async anonymizeSystemTokensCreatedBy(userId: string, tx: TxClient = db) {
    await tx
      .update(systemTokens)
      .set({ createdBy: "[deleted]" })
      .where(eq(systemTokens.createdBy, userId));
  },

  async anonymizeInvitesCreatedBy(userId: string, tx: TxClient = db) {
    await tx.update(invites).set({ createdBy: "[deleted]" }).where(eq(invites.createdBy, userId));
  },

  // Invites addressed TO the deleted user still carry their email (INV-AUTH-006, F-API-155).
  async anonymizeInvitesForEmail(email: string, tx: TxClient = db) {
    await tx.update(invites).set({ email: "[deleted]" }).where(eq(invites.email, email));
  },

  async findSystemTokenByHash(tokenHash: string, tx: TxClient = db) {
    return (
      await tx.select().from(systemTokens).where(eq(systemTokens.tokenHash, tokenHash)).limit(1)
    )[0];
  },

  // PR-104: the grace-period lookup — a token being verified might be the *previous* secret
  // of a rotated identity, not its current one.
  async findSystemTokenByPreviousHash(tokenHash: string, tx: TxClient = db) {
    return (
      await tx
        .select()
        .from(systemTokens)
        .where(eq(systemTokens.previousTokenHash, tokenHash))
        .limit(1)
    )[0];
  },

  async invalidatePendingInvites(email: string, now: string, tx: TxClient = db) {
    await tx
      .update(invites)
      .set({ usedAt: now })
      .where(and(eq(invites.email, email), isNull(invites.usedAt)));
  },

  /** Remove a user's reset tokens when the user is deleted (INV-AUTH-006, F-API-173). */
  async deletePasswordResetsForUser(userId: string, tx: TxClient = db) {
    await tx.delete(passwordResets).where(eq(passwordResets.userId, userId));
  },

  async invalidatePendingResets(userId: string, now: string, tx: TxClient = db) {
    await tx
      .update(passwordResets)
      .set({ usedAt: now })
      .where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt)));
  },
};

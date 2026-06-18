import { db } from "../db.js";
import { users, invites, passwordResets, systemTokens } from "../schema.js";
import { eq, desc, asc } from "drizzle-orm";

/* eslint-disable @typescript-eslint/no-explicit-any */
type TxClient = typeof db | any;
/* eslint-enable @typescript-eslint/no-explicit-any */

export const userRepository = {
  findByEmail(email: string, tx: TxClient = db) {
    return tx.select().from(users).where(eq(users.email, email)).get();
  },

  findById(id: string, tx: TxClient = db) {
    return tx.select().from(users).where(eq(users.id, id)).get();
  },

  createUser(user: typeof users.$inferInsert, tx: TxClient = db) {
    return tx.insert(users).values(user).run();
  },

  updateUser(id: string, values: Partial<typeof users.$inferInsert>, tx: TxClient = db) {
    return tx.update(users).set(values).where(eq(users.id, id)).run();
  },

  deleteUser(id: string, tx: TxClient = db) {
    return tx.delete(users).where(eq(users.id, id)).run();
  },

  listUsers(tx: TxClient = db) {
    return tx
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
      .orderBy(asc(users.email))
      .all();
  },

  countAdmins(tx: TxClient = db): number {
    const results = tx.select({ id: users.id }).from(users).where(eq(users.role, "admin")).all();
    return results.length;
  },

  createInvite(invite: typeof invites.$inferInsert, tx: TxClient = db) {
    return tx.insert(invites).values(invite).run();
  },

  findInviteByHash(tokenHash: string, tx: TxClient = db) {
    return tx.select().from(invites).where(eq(invites.tokenHash, tokenHash)).get();
  },

  markInviteUsed(id: string, usedAt: string, tx: TxClient = db) {
    return tx.update(invites).set({ usedAt }).where(eq(invites.id, id)).run();
  },

  createPasswordReset(reset: typeof passwordResets.$inferInsert, tx: TxClient = db) {
    return tx.insert(passwordResets).values(reset).run();
  },

  findResetByHash(tokenHash: string, tx: TxClient = db) {
    return tx.select().from(passwordResets).where(eq(passwordResets.tokenHash, tokenHash)).get();
  },

  markResetUsed(id: string, usedAt: string, tx: TxClient = db) {
    return tx.update(passwordResets).set({ usedAt }).where(eq(passwordResets.id, id)).run();
  },

  // --- System Tokens ---
  createSystemToken(token: typeof systemTokens.$inferInsert, tx: TxClient = db) {
    return tx.insert(systemTokens).values(token).run();
  },

  listSystemTokens(tx: TxClient = db) {
    return tx
      .select({
        id: systemTokens.id,
        name: systemTokens.name,
        tokenSuffix: systemTokens.tokenSuffix,
        createdBy: systemTokens.createdBy,
        expiresAt: systemTokens.expiresAt,
        revokedAt: systemTokens.revokedAt,
        createdAt: systemTokens.createdAt,
      })
      .from(systemTokens)
      .orderBy(desc(systemTokens.createdAt))
      .all();
  },

  findSystemTokenById(id: string, tx: TxClient = db) {
    return tx.select().from(systemTokens).where(eq(systemTokens.id, id)).get();
  },

  revokeSystemToken(id: string, revokedAt: string, tx: TxClient = db) {
    return tx.update(systemTokens).set({ revokedAt }).where(eq(systemTokens.id, id)).run();
  },

  anonymizeSystemTokensCreatedBy(userId: string, tx: TxClient = db) {
    return tx
      .update(systemTokens)
      .set({ createdBy: "[deleted]" })
      .where(eq(systemTokens.createdBy, userId))
      .run();
  },

  anonymizeInvitesCreatedBy(userId: string, tx: TxClient = db) {
    return tx
      .update(invites)
      .set({ createdBy: "[deleted]" })
      .where(eq(invites.createdBy, userId))
      .run();
  },
};

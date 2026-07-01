import { db } from "../persistence/db.js";
import { systemLogs, users, systemTokens } from "../persistence/tables.js";
import { eq, and, sql, desc } from "drizzle-orm";

/* eslint-disable @typescript-eslint/no-explicit-any */
type TxClient = typeof db | any;
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface AuditLogFilters {
  action?: string;
  actorEmail?: string;
  excludeInvariants?: boolean;
}

export const auditRepository = {
  async getActorEmail(userId: string, tx: TxClient = db): Promise<string | null> {
    const actor = (
      await tx.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1)
    )[0];
    return actor?.email ?? null;
  },

  async getTokenName(tokenId: string, tx: TxClient = db): Promise<string | null> {
    const token = (
      await tx
        .select({ name: systemTokens.name })
        .from(systemTokens)
        .where(eq(systemTokens.id, tokenId))
        .limit(1)
    )[0];
    return token?.name ?? null;
  },

  async createLogEntry(record: typeof systemLogs.$inferInsert, tx: TxClient = db) {
    await tx.insert(systemLogs).values(record);
  },

  async queryAndCount(
    filters: AuditLogFilters,
    limit: number,
    offset: number,
    tx: TxClient = db,
  ): Promise<{ data: any[]; total: number }> {
    const conditions = [];
    if (filters.action) conditions.push(eq(systemLogs.action, filters.action));
    if (filters.actorEmail) conditions.push(eq(systemLogs.actorEmail, filters.actorEmail));
    if (filters.excludeInvariants) {
      conditions.push(sql`${systemLogs.action} NOT LIKE 'invariant.%'`);
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const countResult = (
      await tx
        .select({ count: sql<number>`count(*)` })
        .from(systemLogs)
        .where(where)
    )[0];
    const total = countResult?.count ?? 0;

    const results = await tx
      .select()
      .from(systemLogs)
      .where(where)
      .orderBy(desc(systemLogs.createdAt))
      .limit(limit)
      .offset(offset);

    return { data: results, total };
  },
};

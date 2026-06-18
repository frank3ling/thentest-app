import { db } from "../db.js";
import { systemLogs, users, systemTokens } from "../schema.js";
import { eq, and, sql, desc } from "drizzle-orm";

/* eslint-disable @typescript-eslint/no-explicit-any */
type TxClient = typeof db | any;
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface AuditLogFilters {
  action?: string;
  actorEmail?: string;
}

export const auditRepository = {
  getActorEmail(userId: string, tx: TxClient = db): string | null {
    const actor = tx.select({ email: users.email }).from(users).where(eq(users.id, userId)).get();
    return actor?.email ?? null;
  },

  getTokenName(tokenId: string, tx: TxClient = db): string | null {
    const token = tx
      .select({ name: systemTokens.name })
      .from(systemTokens)
      .where(eq(systemTokens.id, tokenId))
      .get();
    return token?.name ?? null;
  },

  createLogEntry(record: typeof systemLogs.$inferInsert, tx: TxClient = db) {
    return tx.insert(systemLogs).values(record).run();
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

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const countResult = tx
      .select({ count: sql<number>`count(*)` })
      .from(systemLogs)
      .where(where)
      .get();
    const total = countResult?.count ?? 0;

    const results = tx
      .select()
      .from(systemLogs)
      .where(where)
      .orderBy(desc(systemLogs.createdAt))
      .limit(limit)
      .offset(offset)
      .all();

    return { data: results, total };
  },
};

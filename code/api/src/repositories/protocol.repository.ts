import { db } from "../persistence/db.js";
import { protocolEntries, protocolLabels, invariants } from "../persistence/tables.js";
import { eq, and, gte, lte, sql, inArray, desc } from "drizzle-orm";

/* eslint-disable @typescript-eslint/no-explicit-any */
type TxClient = typeof db | any;
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface ProtocolFilters {
  invariantId?: string;
  result?: "passed" | "failed" | "not-testable";
  severity?: "critical" | "high" | "medium" | "low";
  createdBy?: string;
  testedAfter?: string;
  testedBefore?: string;
  labelFilters?: Array<{ key: string; value: string }>;
}

export const protocolRepository = {
  async findById(id: string, tx: TxClient = db) {
    return (await tx.select().from(protocolEntries).where(eq(protocolEntries.id, id)).limit(1))[0];
  },

  async createProtocolEntry(record: typeof protocolEntries.$inferInsert, tx: TxClient = db) {
    await tx.insert(protocolEntries).values(record);
  },

  async insertLabels(rows: Array<typeof protocolLabels.$inferInsert>, tx: TxClient = db) {
    await tx.insert(protocolLabels).values(rows);
  },

  async getLabels(protocolId: string, tx: TxClient = db) {
    return await tx.select().from(protocolLabels).where(eq(protocolLabels.protocolId, protocolId));
  },

  async getLabelsForProtocols(ids: string[], tx: TxClient = db) {
    if (ids.length === 0) return [];
    return await tx.select().from(protocolLabels).where(inArray(protocolLabels.protocolId, ids));
  },

  async anonymizeCreatedBy(userId: string, tx: TxClient = db) {
    await tx
      .update(protocolEntries)
      .set({ createdBy: "[deleted]" })
      .where(eq(protocolEntries.createdBy, userId));
  },

  async queryAndCount(
    filters: ProtocolFilters,
    limit: number,
    offset: number,
    tx: TxClient = db,
  ): Promise<{ data: any[]; total: number }> {
    const conditions = [];

    if (filters.invariantId) conditions.push(eq(protocolEntries.invariantId, filters.invariantId));
    if (filters.result) conditions.push(eq(protocolEntries.result, filters.result));
    if (filters.testedAfter) conditions.push(gte(protocolEntries.testedAt, filters.testedAfter));
    if (filters.testedBefore) conditions.push(lte(protocolEntries.testedAt, filters.testedBefore));
    if (filters.severity) conditions.push(eq(invariants.severity, filters.severity));
    if (filters.createdBy) conditions.push(eq(protocolEntries.createdBy, filters.createdBy));

    if (filters.labelFilters && filters.labelFilters.length > 0) {
      for (const lf of filters.labelFilters) {
        conditions.push(
          sql`exists (
            select 1 from protocol_labels
            where protocol_labels.protocol_id = protocol_entries.id
              and protocol_labels.key = ${lf.key}
              and protocol_labels.value = ${lf.value}
          )`,
        );
      }
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    // Total count (F-API-054)
    const countQuery = filters.severity
      ? tx
          .select({ count: sql<number>`count(*)` })
          .from(protocolEntries)
          .leftJoin(invariants, eq(protocolEntries.invariantId, invariants.id))
      : tx.select({ count: sql<number>`count(*)` }).from(protocolEntries);

    const countResult = (await countQuery.where(where))[0];
    const total = countResult?.count ?? 0;

    // Results query
    const results = await tx
      .select({
        id: protocolEntries.id,
        invariantId: protocolEntries.invariantId,
        invariantTitle: invariants.title, // F-FE-017
        result: protocolEntries.result,
        summary: protocolEntries.summary,
        attachments: protocolEntries.attachments,
        testedAt: protocolEntries.testedAt,
        createdBy: protocolEntries.createdBy,
        createdAt: protocolEntries.createdAt,
      })
      .from(protocolEntries)
      .leftJoin(invariants, eq(protocolEntries.invariantId, invariants.id))
      .where(where)
      .orderBy(desc(protocolEntries.testedAt))
      .limit(limit)
      .offset(offset);

    return { data: results, total };
  },

  async countInWindow(testedAfter: string, tx: TxClient = db): Promise<number> {
    const result = await tx
      .select({ count: sql<number>`count(*)` })
      .from(protocolEntries)
      .where(gte(protocolEntries.testedAt, testedAfter));
    return result[0]?.count ?? 0;
  },
};

import { db, type TxClient } from "../persistence/db.js";
import { protocolEntries, protocolLabels, invariants } from "../persistence/tables.js";
import { eq, and, gte, lte, sql, inArray, desc, type SQL } from "drizzle-orm";

export interface ProtocolFilters {
  invariantId?: string;
  result?: "passed" | "failed" | "not-testable";
  severity?: "critical" | "high" | "medium" | "low";
  testedAfter?: string;
  testedBefore?: string;
  labelFilters?: Array<{ key: string; value: string }>;
}

function protocolConditions(filters: ProtocolFilters): SQL[] {
  const conditions: SQL[] = [];

  if (filters.invariantId) conditions.push(eq(protocolEntries.invariantId, filters.invariantId));
  if (filters.result) conditions.push(eq(protocolEntries.result, filters.result));
  if (filters.testedAfter) conditions.push(gte(protocolEntries.testedAt, filters.testedAfter));
  if (filters.testedBefore) conditions.push(lte(protocolEntries.testedAt, filters.testedBefore));
  if (filters.severity) conditions.push(eq(invariants.severity, filters.severity));

  for (const lf of filters.labelFilters ?? []) {
    conditions.push(
      sql`exists (
          select 1 from protocol_labels
          where protocol_labels.protocol_id = protocol_entries.id
            and protocol_labels.key = ${lf.key}
            and protocol_labels.value = ${lf.value}
        )`,
    );
  }

  return conditions;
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
    const conditions = protocolConditions(filters);
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    // Total count (F-API-054)
    const countQuery = filters.severity
      ? tx
          .select({ count: sql<number>`count(*)`.mapWith(Number) })
          .from(protocolEntries)
          .leftJoin(invariants, eq(protocolEntries.invariantId, invariants.id))
      : tx.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(protocolEntries);

    const countResult = (await countQuery.where(where))[0];
    const total = countResult?.count ?? 0;

    // Results query
    const results = await tx
      .select({
        id: protocolEntries.id,
        invariantId: protocolEntries.invariantId,
        invariantTitle: invariants.title, // F-FE-017
        invariantSeverity: invariants.severity,
        result: protocolEntries.result,
        summary: protocolEntries.summary,
        attachments: protocolEntries.attachments,
        testedAt: protocolEntries.testedAt,
        createdBy: protocolEntries.createdBy,
        source: protocolEntries.source,
        createdAt: protocolEntries.createdAt,
      })
      .from(protocolEntries)
      .leftJoin(invariants, eq(protocolEntries.invariantId, invariants.id))
      .where(where)
      .orderBy(desc(protocolEntries.testedAt), desc(protocolEntries.id)) // fixed order for ties
      .limit(limit)
      .offset(offset);

    return { data: results, total };
  },

  async countInWindow(testedAfter: string, tx: TxClient = db): Promise<number> {
    const result = await tx
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(protocolEntries)
      .where(gte(protocolEntries.testedAt, testedAfter));
    return result[0]?.count ?? 0;
  },
};

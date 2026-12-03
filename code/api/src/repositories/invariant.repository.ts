import { db, type TxClient } from "../persistence/db.js";
import { invariants, invariantLabels } from "../persistence/tables.js";
import { eq, ne, and, or, lte, sql, inArray, desc, type SQL } from "drizzle-orm";
import { escapeLikeQuery } from "../utils.js";

export interface InvariantFilters {
  status?: "pending" | "active" | "inactive" | "archived";
  severity?: "critical" | "high" | "medium" | "low";
  lastResult?: "passed" | "failed" | "not-testable";
  notTestedSinceDays?: number;
  q?: string;
  labelFilters?: Array<{ key: string; value: string }>;
}

/** WHERE conditions for the invariant's own columns (everything but labels). */
function fieldConditions(filters: InvariantFilters): SQL[] {
  const conditions: (SQL | undefined)[] = [];

  if (filters.status) conditions.push(eq(invariants.status, filters.status));
  if (filters.severity) conditions.push(eq(invariants.severity, filters.severity));
  if (filters.lastResult) conditions.push(eq(invariants.lastResult, filters.lastResult));

  if (filters.notTestedSinceDays) {
    const cutoff = new Date(Date.now() - filters.notTestedSinceDays * 86400000).toISOString();
    conditions.push(
      or(lte(invariants.lastTestedAt, cutoff), sql`${invariants.lastTestedAt} IS NULL`),
    );
  }

  if (filters.q) {
    // Pair the escaped pattern with an explicit ESCAPE clause so the escaping
    // in escapeLikeQuery actually takes effect (F-API-107). Drizzle's like()
    // helper cannot emit ESCAPE.
    const pattern = `%${escapeLikeQuery(filters.q)}%`;
    conditions.push(
      or(
        sql`${invariants.title} LIKE ${pattern} ESCAPE '\\'`,
        sql`${invariants.statement} LIKE ${pattern} ESCAPE '\\'`,
      ),
    );
  }

  return conditions.filter((c): c is SQL => c !== undefined);
}

/** Ids of the invariants that carry every one of the given labels. */
async function idsWithAllLabels(
  labelFilters: Array<{ key: string; value: string }>,
  tx: TxClient,
): Promise<string[]> {
  const labelConditions = labelFilters.map(
    (lf) => sql`(${invariantLabels.key} = ${lf.key} AND ${invariantLabels.value} = ${lf.value})`,
  );
  const matchingRows = await tx
    .select({ invariantId: invariantLabels.invariantId })
    .from(invariantLabels)
    .where(or(...labelConditions))
    .groupBy(invariantLabels.invariantId)
    .having(
      sql`COUNT(DISTINCT ${invariantLabels.key} || ':' || ${invariantLabels.value}) = ${labelFilters.length}`,
    );
  return matchingRows.map((r) => r.invariantId);
}

/** Newest first, by the date that matters for the status tab. */
function sortColumn(status: InvariantFilters["status"]) {
  switch (status) {
    case "active":
      return invariants.lastTestedAt;
    case "inactive":
    case "archived":
      return invariants.updatedAt;
    default: // "pending" and no status filter
      return invariants.createdAt;
  }
}

export const invariantRepository = {
  async findById(id: string, tx: TxClient = db) {
    return (await tx.select().from(invariants).where(eq(invariants.id, id)).limit(1))[0];
  },

  async createInvariant(record: typeof invariants.$inferInsert, tx: TxClient = db) {
    await tx.insert(invariants).values(record);
  },

  async insertLabels(rows: Array<typeof invariantLabels.$inferInsert>, tx: TxClient = db) {
    await tx.insert(invariantLabels).values(rows);
  },

  async deleteLabels(invariantId: string, tx: TxClient = db) {
    await tx.delete(invariantLabels).where(eq(invariantLabels.invariantId, invariantId));
  },

  async getLabels(invariantId: string, tx: TxClient = db) {
    return await tx
      .select()
      .from(invariantLabels)
      .where(eq(invariantLabels.invariantId, invariantId));
  },

  async getLabelsForInvariants(ids: string[], tx: TxClient = db) {
    if (ids.length === 0) return [];
    return await tx.select().from(invariantLabels).where(inArray(invariantLabels.invariantId, ids));
  },

  /**
   * All distinct label key/value pairs across ALL invariants — the facet source
   * for the list filters (F-FE-052). Replaces the frontend's page-limited sampling.
   */
  /** With `status`, only pairs carried by invariants of that status (INV-MGMT-012); one query. */
  async getLabelFacets(
    status?: InvariantFilters["status"],
    tx: TxClient = db,
  ): Promise<Array<{ key: string; value: string }>> {
    const pairs = { key: invariantLabels.key, value: invariantLabels.value };
    if (!status) {
      return await tx
        .selectDistinct(pairs)
        .from(invariantLabels)
        .orderBy(invariantLabels.key, invariantLabels.value);
    }
    return await tx
      .selectDistinct(pairs)
      .from(invariantLabels)
      .innerJoin(invariants, eq(invariants.id, invariantLabels.invariantId))
      .where(eq(invariants.status, status))
      .orderBy(invariantLabels.key, invariantLabels.value);
  },

  async updateInvariant(
    id: string,
    values: Partial<typeof invariants.$inferInsert>,
    tx: TxClient = db,
  ) {
    await tx.update(invariants).set(values).where(eq(invariants.id, id));
  },

  async updateStatus(
    id: string,
    status: "pending" | "active" | "inactive" | "archived",
    updatedBy: string,
    updatedAt: string,
    expectedStatus: "pending" | "active" | "inactive" | "archived",
    tx: TxClient = db,
  ): Promise<number> {
    // Conditional on the expected current status so two concurrent transitions
    // cannot both succeed and violate the state machine (F-API-109, INV-MGMT-003).
    const result = await tx
      .update(invariants)
      .set({ status, updatedBy, updatedAt })
      .where(and(eq(invariants.id, id), eq(invariants.status, expectedStatus)));
    return result.rowsAffected ?? (result as { rowCount?: number }).rowCount ?? 0;
  },

  async updateDenormalization(
    id: string,
    result: "passed" | "failed" | "not-testable",
    now: string,
    tx: TxClient = db,
  ): Promise<number> {
    // updatedAt stays: it is the last edit, not the last result (PR-137).
    const invUpdate: Record<string, string> = {
      lastTestedAt: now,
      lastResult: result,
    };
    if (result === "passed") {
      invUpdate.lastSuccessAt = now;
    }
    // Conditional on "not archived", so an archive committed after the caller's read
    // still blocks the result (INV-PROT-009); 0 rows tells the caller to roll back.
    const res = await tx
      .update(invariants)
      .set(invUpdate)
      .where(and(eq(invariants.id, id), ne(invariants.status, "archived")));
    return res.rowsAffected ?? (res as { rowCount?: number }).rowCount ?? 0;
  },

  async anonymizeCreatedBy(userId: string, tx: TxClient = db) {
    await tx
      .update(invariants)
      .set({ createdBy: "[deleted]" })
      .where(eq(invariants.createdBy, userId));
  },

  async anonymizeUpdatedBy(userId: string, tx: TxClient = db) {
    await tx
      .update(invariants)
      .set({ updatedBy: "[deleted]" })
      .where(eq(invariants.updatedBy, userId));
  },

  async queryAndCount(
    filters: InvariantFilters,
    limit: number,
    offset: number,
    tx: TxClient = db,
  ): Promise<{ data: any[]; total: number }> {
    const conditions = fieldConditions(filters);

    if (filters.labelFilters && filters.labelFilters.length > 0) {
      const matchingIds = await idsWithAllLabels(filters.labelFilters, tx);
      if (matchingIds.length === 0) {
        return { data: [], total: 0 };
      }
      conditions.push(inArray(invariants.id, matchingIds));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    // Total count
    const countResult = (
      await tx
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(invariants)
        .where(where)
    )[0];
    const total = countResult?.count ?? 0;

    // Ties (e.g. every never-tested invariant has lastTestedAt NULL) need a fixed order, or
    // SQLite may return them differently per page and pagination repeats or skips rows.
    const orderBy = [
      desc(sortColumn(filters.status)),
      desc(invariants.createdAt),
      desc(invariants.id),
    ];

    const results = await tx
      .select({
        id: invariants.id,
        title: invariants.title,
        statement: invariants.statement,
        status: invariants.status,
        severity: invariants.severity,
        lastTestedAt: invariants.lastTestedAt,
        lastResult: invariants.lastResult,
        lastSuccessAt: invariants.lastSuccessAt,
        createdBy: invariants.createdBy,
        createdAt: invariants.createdAt,
        updatedAt: invariants.updatedAt,
      })
      .from(invariants)
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset);

    return { data: results, total };
  },
};

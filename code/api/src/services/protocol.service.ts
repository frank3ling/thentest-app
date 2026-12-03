import { protocolRepository, ProtocolFilters } from "../repositories/protocol.repository.js";

/** List filters as REST and MCP receive them; sessionId/release are stored as labels. */
export interface ProtocolListFilters extends ProtocolFilters {
  sessionId?: string;
  release?: string;
}
import { invariantRepository } from "../repositories/invariant.repository.js";
import { db } from "../persistence/db.js";
import { randomUUID } from "crypto";
import { AppError } from "../errors.js";
import { resolveCreatedBy, resolveCreatedByBatch, toLabelRecord, groupLabels } from "../utils.js";
import type { AuthContext } from "../auth-context.js";

export interface CreateProtocolInput {
  invariantId: string;
  result: "passed" | "failed" | "not-testable";
  agent?: string;
  sessionId?: string;
  release?: string;
  notes?: string;
  summary?: string;
  context?: Record<string, string>;
  attachments?: Array<{
    url: string;
    type: "image" | "video" | "log" | "other";
    name?: string;
    sizeBytes?: number;
  }>;
  labels?: Record<string, string>;
}

/**
 * Labels for a new entry: the explicit labels, plus agent/sessionId/release/context as the labels
 * "agent"/"session"/"release"/"context.<key>" — an explicit label of the same key wins.
 */
function protocolLabelsFor(params: CreateProtocolInput): Record<string, string> {
  const labels: Record<string, string> = { ...params.labels };
  const fields: [string, string | undefined][] = [
    ["agent", params.agent],
    ["session", params.sessionId],
    ["release", params.release],
  ];
  for (const [key, val] of fields) {
    if (val && !labels[key]) labels[key] = val;
  }
  // Unlike the fields above, an empty context value still becomes a label.
  for (const [key, val] of Object.entries(params.context ?? {})) {
    if (!labels[`context.${key}`]) labels[`context.${key}`] = val;
  }
  return labels;
}

export const protocolService = {
  async createProtocolEntry(params: CreateProtocolInput, auth: AuthContext) {
    const inv = await invariantRepository.findById(params.invariantId);
    if (!inv) {
      throw new AppError("Invariant not found", 404);
    }
    // No results for archived invariants (INV-PROT-009): no entry, invariant unchanged.
    if (inv.status === "archived") {
      throw new AppError("Invariant is archived; results are not accepted", 409);
    }

    const now = new Date().toISOString();
    const id = randomUUID();

    const summary = params.summary ?? params.notes ?? null;
    const attachments = params.attachments ?? null;

    const record = {
      id,
      invariantId: params.invariantId,
      result: params.result,
      summary,
      attachments,
      testedAt: now,
      createdBy: auth.userId,
      source: auth.source,
      createdAt: now,
    };

    const labelsToInsert = protocolLabelsFor(params);

    await db.transaction(async (tx) => {
      await protocolRepository.createProtocolEntry(record, tx);

      // Insert labels
      const labelRows = Object.entries(labelsToInsert).map(([key, value]) => ({
        protocolId: id,
        key,
        value,
      }));
      if (labelRows.length > 0) {
        await protocolRepository.insertLabels(labelRows, tx);
      }

      // Denormalize stats onto the invariant (REQ-PROT-002)
      const affected = await invariantRepository.updateDenormalization(
        params.invariantId,
        params.result,
        now,
        tx,
      );
      // 0 rows → archived between the check above and this write (INV-PROT-009); the
      // error rolls back the entry and its labels.
      if (affected === 0) {
        throw new AppError("Invariant is archived; results are not accepted", 409);
      }
    });

    // Same shape as GET /protocol/:id (published contract, ProtocolEntry schema).
    const created = await this.getProtocolEntry(id);
    if (!created) throw new AppError("Created record not found", 500);
    return created;
  },

  async listProtocolEntries(filters: ProtocolListFilters, limit: number, offset: number) {
    // sessionId/release are written as the labels "session"/"release" on create
    // (above), so they are read back the same way (PR-124).
    const { sessionId, release, ...rest } = filters;
    const labelFilters = [...(rest.labelFilters ?? [])];
    if (sessionId) labelFilters.push({ key: "session", value: sessionId });
    if (release) labelFilters.push({ key: "release", value: release });
    const { data, total } = await protocolRepository.queryAndCount(
      { ...rest, labelFilters },
      limit,
      offset,
    );

    const ids = data.map((r) => r.id);
    const allLabels = await protocolRepository.getLabelsForProtocols(ids);

    const labelMap = groupLabels(allLabels, "protocolId");

    const creatorIds = data.map((r) => r.createdBy);
    const creatorMap = await resolveCreatedByBatch(creatorIds);

    const dataWithLabels = data.map((r) => ({
      ...r,
      labels: labelMap.get(r.id) ?? {},
      attachments: r.attachments ?? [],
      createdByDisplay: creatorMap.get(r.createdBy) ?? r.createdBy,
    }));

    return { data: dataWithLabels, total };
  },

  async getProtocolEntry(id: string) {
    const result = await protocolRepository.findById(id);
    if (!result) return null;

    const labels = await protocolRepository.getLabels(id);
    const labelsObj = toLabelRecord(labels);

    return {
      ...result,
      labels: labelsObj,
      attachments: result.attachments ?? [],
      createdByDisplay: await resolveCreatedBy(result.createdBy),
    };
  },
};

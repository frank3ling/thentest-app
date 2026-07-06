import { protocolRepository, ProtocolFilters } from "../repositories/protocol.repository.js";
import { invariantRepository } from "../repositories/invariant.repository.js";
import { db } from "../persistence/db.js";
import { randomUUID } from "crypto";
import { AppError } from "../errors.js";
import { resolveCreatedBy, resolveCreatedByBatch } from "../utils.js";
import type { AuthContext } from "../middleware/auth.middleware.js";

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

export const protocolService = {
  async createProtocolEntry(params: CreateProtocolInput, auth: AuthContext) {
    const inv = await invariantRepository.findById(params.invariantId);
    if (!inv) {
      throw new AppError("Invariant not found", 404);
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

    const labelsToInsert: Record<string, string> = { ...params.labels };
    if (params.agent && !labelsToInsert.agent) {
      labelsToInsert.agent = params.agent;
    }
    if (params.sessionId && !labelsToInsert.session) {
      labelsToInsert.session = params.sessionId;
    }
    if (params.release && !labelsToInsert.release) {
      labelsToInsert.release = params.release;
    }
    if (params.context) {
      for (const [key, val] of Object.entries(params.context)) {
        if (!labelsToInsert[`context.${key}`]) {
          labelsToInsert[`context.${key}`] = val as string;
        }
      }
    }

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
      await invariantRepository.updateDenormalization(params.invariantId, params.result, now, tx);
    });

    return {
      ...record,
      labels: labelsToInsert,
      attachments: attachments ?? [],
    };
  },

  async listProtocolEntries(filters: ProtocolFilters, limit: number, offset: number) {
    const { data, total } = await protocolRepository.queryAndCount(filters, limit, offset);

    const ids = data.map((r) => r.id);
    const allLabels = await protocolRepository.getLabelsForProtocols(ids);

    const labelMap = new Map<string, Record<string, string>>();
    for (const l of allLabels) {
      let obj = labelMap.get(l.protocolId);
      if (!obj) {
        obj = {};
        labelMap.set(l.protocolId, obj);
      }
      obj[l.key] = l.value;
    }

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
    const labelsObj = labels.reduce(
      (acc: Record<string, string>, row: { key: string; value: string }) => {
        acc[row.key] = row.value;
        return acc;
      },
      {} as Record<string, string>,
    );

    return {
      ...result,
      labels: labelsObj,
      attachments: result.attachments ?? [],
      createdByDisplay: await resolveCreatedBy(result.createdBy),
    };
  },
};

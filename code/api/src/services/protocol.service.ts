import { protocolRepository, ProtocolFilters } from "../repositories/protocol.repository.js";
import { invariantRepository } from "../repositories/invariant.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { db } from "../persistence/db.js";
import { randomUUID } from "crypto";

async function resolveCreatedBy(createdBy: string): Promise<string> {
  if (createdBy === "mcp-agent" || createdBy === "[deleted]") {
    return createdBy;
  }
  if (createdBy.startsWith("token:")) {
    const tokenId = createdBy.slice(6);
    const token = await userRepository.findSystemTokenById(tokenId);
    return token ? `Agent with ${token.name}` : createdBy;
  }
  const user = await userRepository.findById(createdBy);
  return user?.email ?? createdBy;
}

export const protocolService = {
  async createProtocolEntry(params: any, auth: any) {
    const inv = await invariantRepository.findById(params.invariantId);
    if (!inv) {
      const error = new Error("Invariant not found") as any;
      error.statusCode = 404;
      throw error;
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

    const dataWithLabels = await Promise.all(
      data.map(async (r) => ({
        ...r,
        labels: labelMap.get(r.id) ?? {},
        attachments: r.attachments ?? [],
        createdByDisplay: await resolveCreatedBy(r.createdBy),
      })),
    );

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

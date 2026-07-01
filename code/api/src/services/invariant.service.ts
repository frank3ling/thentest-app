import { invariantRepository, InvariantFilters } from "../repositories/invariant.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { auditService } from "./audit.service.js";
import { db } from "../persistence/db.js";
import { randomUUID } from "crypto";

const generateInvariantId = () => randomUUID();

const VALID_TRANSITIONS: Record<string, string[]> = {
  pending: ["active", "archived"],
  active: ["inactive", "archived"],
  inactive: ["active", "archived"],
  archived: ["pending"],
};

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

export const invariantService = {
  async createInvariant(fields: any, labels: Record<string, string> | undefined, auth: any) {
    const now = new Date().toISOString();
    const createdBy = auth.userId;
    const id = generateInvariantId();

    const record = {
      ...fields,
      id,
      status: "pending" as const,
      createdBy,
      updatedBy: null,
      source: auth.source,
      lastTestedAt: null,
      lastResult: null,
      lastSuccessAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction(async (tx) => {
      await invariantRepository.createInvariant(record, tx);

      if (labels && Object.keys(labels).length > 0) {
        const labelRows = Object.entries(labels).map(([key, value]) => ({
          invariantId: id,
          key,
          value,
        }));
        await invariantRepository.insertLabels(labelRows, tx);
      }

      await auditService.logEvent(tx, auth, "invariant.created", id, fields.title, {
        source: auth.source,
      });
    });

    return { ...record, labels: labels ?? {} };
  },

  async listInvariants(filters: InvariantFilters, limit: number, offset: number) {
    const { data, total } = await invariantRepository.queryAndCount(filters, limit, offset);

    const ids = data.map((r) => r.id);
    const allLabels = await invariantRepository.getLabelsForInvariants(ids);

    const labelMap = new Map<string, Record<string, string>>();
    for (const l of allLabels) {
      let obj = labelMap.get(l.invariantId);
      if (!obj) {
        obj = {};
        labelMap.set(l.invariantId, obj);
      }
      obj[l.key] = l.value;
    }

    const dataWithLabels = await Promise.all(
      data.map(async (r) => ({
        ...r,
        labels: labelMap.get(r.id) ?? {},
        createdByDisplay: await resolveCreatedBy(r.createdBy),
      })),
    );

    return { data: dataWithLabels, total };
  },

  async getInvariant(id: string) {
    const result = await invariantRepository.findById(id);
    if (!result) return null;

    const labels = await invariantRepository.getLabels(id);
    const labelObj: Record<string, string> = {};
    for (const l of labels) labelObj[l.key] = l.value;

    const createdByDisplay = await resolveCreatedBy(result.createdBy);

    return { ...result, labels: labelObj, createdByDisplay };
  },

  async updateInvariant(
    id: string,
    fields: any,
    labels: Record<string, string> | undefined,
    auth: any,
  ) {
    const existing = await invariantRepository.findById(id);
    if (!existing) {
      const error = new Error("Not found") as any;
      error.statusCode = 404;
      throw error;
    }
    if (existing.status === "archived") {
      const error = new Error("Cannot edit archived invariant") as any;
      error.statusCode = 409;
      throw error;
    }

    const allowedFields = { ...fields } as any;
    delete allowedFields.id;
    delete allowedFields.createdAt;
    delete allowedFields.createdBy;
    delete allowedFields.source;

    const updates = {
      ...allowedFields,
      updatedBy: auth.userId,
      updatedAt: new Date().toISOString(),
    };

    await db.transaction(async (tx) => {
      await invariantRepository.updateInvariant(id, updates, tx);

      if (labels !== undefined) {
        await invariantRepository.deleteLabels(id, tx);
        if (Object.keys(labels).length > 0) {
          const labelRows = Object.entries(labels).map(([key, value]) => ({
            invariantId: id,
            key,
            value,
          }));
          await invariantRepository.insertLabels(labelRows, tx);
        }
      }

      // Detect fields changed for audit logging
      const fieldsChanged: string[] = [];
      for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined && value !== existing[key as keyof typeof existing]) {
          fieldsChanged.push(key);
        }
      }
      if (labels !== undefined) {
        const oldLabels = await invariantRepository.getLabels(id, tx);
        const oldLabelsObj = oldLabels.reduce(
          (acc: Record<string, string>, row: { key: string; value: string }) => {
            acc[row.key] = row.value;
            return acc;
          },
          {} as Record<string, string>,
        );
        if (JSON.stringify(oldLabelsObj) !== JSON.stringify(labels)) {
          fieldsChanged.push("labels");
        }
      }

      if (fieldsChanged.length > 0) {
        await auditService.logEvent(tx, auth, "invariant.updated", id, existing.title, {
          fieldsChanged,
        });
      }
    });

    return this.getInvariant(id);
  },

  async changeStatus(
    id: string,
    targetStatus: "pending" | "active" | "inactive" | "archived",
    comment: string | undefined,
    auth: any,
  ) {
    const existing = await invariantRepository.findById(id);
    if (!existing) {
      const error = new Error("Not found") as any;
      error.statusCode = 404;
      throw error;
    }

    if (existing.status === targetStatus) {
      return this.getInvariant(id);
    }

    const validTargets = VALID_TRANSITIONS[existing.status] || [];
    if (!validTargets.includes(targetStatus)) {
      const error = new Error(`Invalid transition: ${existing.status} → ${targetStatus}`) as any;
      error.statusCode = 409;
      throw error;
    }

    await db.transaction(async (tx) => {
      await invariantRepository.updateStatus(
        id,
        targetStatus,
        auth.userId,
        new Date().toISOString(),
        tx,
      );
      await auditService.logEvent(tx, auth, "invariant.status-changed", id, existing.title, {
        oldStatus: existing.status,
        newStatus: targetStatus,
        comment: comment ?? null,
      });
    });

    return this.getInvariant(id);
  },
};

import { invariantRepository, InvariantFilters } from "../repositories/invariant.repository.js";
import { events } from "../events.js";
import { db } from "../persistence/db.js";
import { randomUUID } from "crypto";
import { AppError } from "../errors.js";
import { resolveCreatedBy, resolveCreatedByBatch } from "../utils.js";
import type { AuthContext } from "../middleware/auth.middleware.js";

const generateInvariantId = () => randomUUID();

const VALID_TRANSITIONS: Record<string, string[]> = {
  pending: ["active", "archived"],
  active: ["inactive", "archived"],
  inactive: ["active", "archived"],
  archived: ["pending"],
};

export interface CreateInvariantInput {
  title: string;
  statement: string;
  severity: "critical" | "high" | "medium" | "low";
  assertion: string;
  failureIndicator: string;
  referenceUrl: string;
  precondition?: string;
  verificationHint?: string;
}

export interface UpdateInvariantInput {
  title?: string;
  statement?: string;
  severity?: "critical" | "high" | "medium" | "low";
  assertion?: string;
  failureIndicator?: string;
  referenceUrl?: string;
  precondition?: string;
  verificationHint?: string;
}

export const invariantService = {
  async createInvariant(
    fields: CreateInvariantInput,
    labels: Record<string, string> | undefined,
    auth: AuthContext,
  ) {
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

      await events.emit("invariant:created", {
        tx,
        auth,
        record: { id, title: fields.title, source: auth.source },
      });
    });

    return { ...record, labels: labels ?? {} };
  },

  /** Distinct label key/value pairs for filter facets (F-FE-052). */
  async getLabelFacets() {
    const rows = await invariantRepository.getLabelFacets();
    const facets: Record<string, string[]> = {};
    for (const { key, value } of rows) {
      (facets[key] ??= []).push(value);
    }
    return facets;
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

    const creatorIds = data.map((r) => r.createdBy);
    const creatorMap = await resolveCreatedByBatch(creatorIds);

    const dataWithLabels = data.map((r) => ({
      ...r,
      labels: labelMap.get(r.id) ?? {},
      createdByDisplay: creatorMap.get(r.createdBy) ?? r.createdBy,
    }));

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
    fields: UpdateInvariantInput,
    labels: Record<string, string> | undefined,
    auth: AuthContext,
  ) {
    const existing = await invariantRepository.findById(id);
    if (!existing) {
      throw new AppError("Not found", 404);
    }
    if (existing.status === "archived") {
      throw new AppError("Cannot edit archived invariant", 409);
    }

    const allowedFields = { ...fields } as Record<string, any>;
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
      // Capture the labels BEFORE mutating them — otherwise the diff below would
      // compare the new labels against themselves and never record a change
      // (F-API-108).
      let oldLabelsObj: Record<string, string> | undefined;
      if (labels !== undefined) {
        const oldLabels = await invariantRepository.getLabels(id, tx);
        oldLabelsObj = oldLabels.reduce(
          (acc: Record<string, string>, row: { key: string; value: string }) => {
            acc[row.key] = row.value;
            return acc;
          },
          {} as Record<string, string>,
        );
      }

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
      if (labels !== undefined && oldLabelsObj !== undefined) {
        const sortedOld = JSON.stringify(Object.entries(oldLabelsObj).sort());
        const sortedNew = JSON.stringify(Object.entries(labels).sort());
        if (sortedOld !== sortedNew) {
          fieldsChanged.push("labels");
        }
      }

      if (fieldsChanged.length > 0) {
        await events.emit("invariant:updated", {
          tx,
          auth,
          record: { id, title: existing.title, fieldsChanged },
        });
      }
    });

    return this.getInvariant(id);
  },

  async changeStatus(
    id: string,
    targetStatus: "pending" | "active" | "inactive" | "archived",
    comment: string | undefined,
    auth: AuthContext,
  ) {
    const existing = await invariantRepository.findById(id);
    if (!existing) {
      throw new AppError("Not found", 404);
    }

    if (existing.status === targetStatus) {
      return this.getInvariant(id);
    }

    const validTargets = VALID_TRANSITIONS[existing.status] || [];
    if (!validTargets.includes(targetStatus)) {
      throw new AppError(`Invalid transition: ${existing.status} → ${targetStatus}`, 409);
    }

    await db.transaction(async (tx) => {
      const affected = await invariantRepository.updateStatus(
        id,
        targetStatus,
        auth.userId,
        new Date().toISOString(),
        existing.status,
        tx,
      );
      // 0 rows → the status changed under us between read and write (F-API-109).
      if (affected === 0) {
        throw new AppError(`Invalid transition: status changed concurrently`, 409);
      }
      await events.emit("invariant:status-changed", {
        tx,
        auth,
        record: {
          id,
          title: existing.title,
          oldStatus: existing.status,
          newStatus: targetStatus,
          comment: comment ?? null,
        },
      });
    });

    return this.getInvariant(id);
  },
};

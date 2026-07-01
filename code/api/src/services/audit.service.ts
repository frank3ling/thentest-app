import { auditRepository, AuditLogFilters } from "../repositories/audit.repository.js";
import { licenseService } from "./license.service.js";
import { db } from "../persistence/db.js";
import { randomUUID } from "crypto";

/* eslint-disable @typescript-eslint/no-explicit-any */
type TxClient = typeof db | any;
/* eslint-enable @typescript-eslint/no-explicit-any */

export const auditService = {
  async logEvent(
    tx: TxClient,
    auth: { userId: string; type: string; source: string; ipAddress?: string | null },
    action: string,
    targetId: string | null,
    targetLabel: string | null,
    meta: Record<string, unknown> | null = null,
  ) {
    let actorEmail = "unknown";
    if (auth.type === "session") {
      actorEmail = (await auditRepository.getActorEmail(auth.userId, tx)) ?? "unknown";
    } else if (auth.type === "system-token") {
      const tokenId = auth.userId.startsWith("token:") ? auth.userId.slice(6) : auth.userId;
      const tokenName = await auditRepository.getTokenName(tokenId, tx);
      actorEmail = tokenName ? `Token: ${tokenName}` : auth.userId;
    } else {
      actorEmail = auth.userId;
    }

    await auditRepository.createLogEntry(
      {
        id: randomUUID(),
        action,
        actorId: auth.userId,
        actorEmail,
        targetId,
        targetLabel,
        meta,
        ipAddress: auth.ipAddress ?? null,
        createdAt: new Date().toISOString(),
      },
      tx,
    );
  },

  async getAuditTrail(filters: AuditLogFilters, limit: number, offset: number) {
    const finalFilters = { ...filters };
    if (!licenseService.isFeatureAllowed("pro")) {
      finalFilters.excludeInvariants = true;
    }
    return auditRepository.queryAndCount(finalFilters, limit, offset);
  },
};

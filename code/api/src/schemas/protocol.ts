import { z } from "zod";
import {
  ProtocolResult,
  Attachment,
  SUMMARY_DESCRIPTION,
  NOTES_DESCRIPTION,
} from "../openapi/registry.js";

/**
 * Request fields of POST /api/v1/protocol — one definition for validation (routes/protocol.ts)
 * and the OpenAPI registration (PR-124, Vorschlag 3).
 */
export const protocolEntryFields = {
  invariantId: z.string().min(1),
  result: ProtocolResult,
  // Backward compatibility keys
  agent: z.string().optional(),
  sessionId: z.string().optional(),
  release: z.string().optional(),
  notes: z.string().optional().describe(NOTES_DESCRIPTION),
  context: z.record(z.string(), z.string()).optional(),
  // New keys
  summary: z.string().optional().describe(SUMMARY_DESCRIPTION),
  attachments: z.array(Attachment).optional(),
  labels: z.record(z.string(), z.string()).optional(),
};

/**
 * INV-PROT-002: failed and not-testable need a non-blank summary (or legacy notes).
 * Shared by the REST schema below and the MCP tool, which answers with its own text.
 */
export function isSummaryMissing(data: {
  result: string;
  summary?: string | null;
  notes?: string | null;
}): boolean {
  const summary = data.summary ?? data.notes;
  return (data.result === "failed" || data.result === "not-testable") && !summary?.trim();
}

export const createProtocolSchema = z
  .object(protocolEntryFields)
  .refine((data) => !isSummaryMissing(data), {
    message:
      "summary (describing expectation, reality, execution path, and diagnostics) is required when result is 'failed' or 'not-testable'",
    path: ["summary"],
  });

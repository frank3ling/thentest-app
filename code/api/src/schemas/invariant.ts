import { z } from "zod";
import { Severity } from "../openapi/registry.js";

// referenceUrl is agent-writable and later rendered as <a href> in the admin UI.
// Restrict it to http(s) so stored javascript:/data: schemes cannot become an
// XSS-on-click vector (F-API-099). Defense-in-depth alongside the frontend guard.
export const httpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), {
    message: "referenceUrl must be an http(s) URL",
  });

/**
 * The writable fields of an invariant — the single source for REST validation, the OpenAPI
 * registration and the MCP tools (PR-124, Vorschlag 5). Never add id, createdAt, createdBy,
 * source (INV-MGMT-004) or status (INV-MGMT-003): the Bauplan tests read this literal.
 */
export const invariantFields = {
  title: z.string().min(1),
  statement: z.string().min(1),
  severity: Severity,
  assertion: z.string().min(1),
  failureIndicator: z.string().min(1),
  referenceUrl: httpUrl,
  precondition: z.string().optional(),
  verificationHint: z.string().optional(),
  labels: z.record(z.string(), z.string()).optional(),
};

export const createInvariantSchema = z.object(invariantFields);
export const updateInvariantSchema = createInvariantSchema.partial();

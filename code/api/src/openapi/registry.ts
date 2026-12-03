import { OpenAPIRegistry, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

extendZodWithOpenApi(z);

export const registry = new OpenAPIRegistry();

// --- Shared schemas ---

// Domain enums, Attachment and the summary texts live in schemas/common.ts (domain schemas
// and MCP import them from there); re-exported here for the OpenAPI registrations.
export {
  Severity,
  InvariantStatus,
  Source,
  ProtocolResult,
  Attachment,
  SUMMARY_DESCRIPTION,
  NOTES_DESCRIPTION,
} from "../schemas/common.js";
import {
  Severity,
  InvariantStatus,
  Source,
  ProtocolResult,
  Attachment,
  SUMMARY_DESCRIPTION,
} from "../schemas/common.js";

export const Invariant = z
  .object({
    id: z.string(),
    title: z.string(),
    statement: z.string(),
    status: InvariantStatus,
    severity: Severity,
    precondition: z.string().nullable(),
    assertion: z.string(),
    failureIndicator: z.string(),
    referenceUrl: z.string(),
    verificationHint: z.string().nullable(),
    labels: z.record(z.string(), z.string()),
    lastTestedAt: z.string().nullable(),
    lastResult: ProtocolResult.nullable(),
    lastSuccessAt: z.string().nullable(),
    createdBy: z.string(),
    createdByDisplay: z.string().nullable(),
    updatedBy: z.string().nullable(),
    source: Source,
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("Invariant");

// The list endpoint returns a lighter projection than the single-item schema:
// the repository select omits the heavy/detail fields below (F-API-114). Keeping
// this schema derived from Invariant guarantees the two never drift.
export const InvariantListItem = Invariant.omit({
  precondition: true,
  assertion: true,
  failureIndicator: true,
  referenceUrl: true,
  verificationHint: true,
  updatedBy: true,
  source: true,
}).openapi("InvariantListItem");

export const PaginationMeta = z
  .object({
    total: z.number(),
    limit: z.number(),
    offset: z.number(),
    page: z.number(),
    totalPages: z.number(),
  })
  .openapi("PaginationMeta");

export function makePaginatedSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    data: z.array(itemSchema),
    meta: PaginationMeta,
  });
}

export const ProtocolEntry = z
  .object({
    id: z.string().uuid(),
    invariantId: z.string(),
    result: ProtocolResult,
    summary: z.string().nullable().openapi({ description: SUMMARY_DESCRIPTION }),
    attachments: z.array(Attachment),
    labels: z.record(z.string(), z.string()),
    testedAt: z.string().datetime(),
    createdBy: z.string(),
    createdByDisplay: z.string().nullable(),
    source: Source,
    createdAt: z.string().datetime(),
  })
  .openapi("ProtocolEntry");

// The list adds the title and severity of the invariant, so a list view needs no second
// request per row (F-FE-017). Both are null only for an entry whose invariant is gone.
export const ProtocolListItem = ProtocolEntry.extend({
  invariantTitle: z.string().nullable(),
  invariantSeverity: Severity.nullable(),
}).openapi("ProtocolListItem");

export const ErrorResponse = z
  .object({
    error: z.string(),
    details: z.array(z.object({ message: z.string() })).optional(),
  })
  .openapi("ErrorResponse");

// --- Security ---

export const bearerAuth = registry.registerComponent("securitySchemes", "BearerToken", {
  type: "http",
  scheme: "bearer",
  description: "System token (API key) for service-to-service access",
});

export const cookieAuth = registry.registerComponent("securitySchemes", "SessionCookie", {
  type: "apiKey",
  in: "cookie",
  name: "session",
  description: "JWT session cookie set after login",
});

// --- Health ---

registry.registerPath({
  method: "get",
  path: "/api/v1/health",
  summary: "Health check",
  responses: {
    200: {
      description: "Server is healthy",
      content: {
        "application/json": {
          schema: z.object({ status: z.literal("ok"), timestamp: z.string().datetime() }),
        },
      },
    },
    503: {
      description: "Database unreachable (INV-DB-006)",
      content: {
        "application/json": {
          schema: z.object({
            status: z.literal("unavailable"),
            timestamp: z.string().datetime(),
          }),
        },
      },
    },
  },
});

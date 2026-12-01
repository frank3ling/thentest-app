import { OpenAPIRegistry, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

extendZodWithOpenApi(z);

export const registry = new OpenAPIRegistry();

// --- Shared schemas ---

export const Severity = z.enum(["critical", "high", "medium", "low"]).openapi("Severity");

export const InvariantStatus = z
  .enum(["pending", "active", "inactive", "archived"])
  .openapi("InvariantStatus");

export const ProtocolResult = z
  .enum(["passed", "failed", "not-testable"])
  .openapi("ProtocolResult");

// Attachment of a protocol entry — shared by the response schema below, the request
// schema (schemas/protocol.ts) and the MCP tool (PR-124).
export const Attachment = z.object({
  url: z.string(),
  type: z.enum(["image", "video", "log", "other"]),
  name: z.string().optional(),
  sizeBytes: z.number().optional(),
});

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
    source: z.string(),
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
    summary: z.string().nullable().openapi({
      description:
        "Markdown summary of verification. For failed/not-testable results, this MUST describe expectation, reality, execution path, and diagnostic logs (refer to 'reporting_instructions' prompt for the exact template).",
    }),
    attachments: z.array(Attachment).nullable(),
    labels: z.record(z.string(), z.string()),
    testedAt: z.string().datetime(),
    createdBy: z.string(),
    createdAt: z.string().datetime(),
  })
  .openapi("ProtocolEntry");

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

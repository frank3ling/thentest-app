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
    labels: z.record(z.string()),
    lastTestedAt: z.string().nullable(),
    lastResult: ProtocolResult.nullable(),
    lastSuccessAt: z.string().nullable(),
    createdBy: z.string(),
    updatedBy: z.string().nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("Invariant");

export const ProtocolEntry = z
  .object({
    id: z.string().uuid(),
    invariantId: z.string(),
    result: ProtocolResult,
    summary: z.string().nullable(),
    attachments: z
      .array(
        z.object({
          url: z.string(),
          type: z.enum(["image", "video", "log", "other"]),
          name: z.string().optional(),
          sizeBytes: z.number().optional(),
        }),
      )
      .nullable(),
    labels: z.record(z.string()),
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

export const SystemLogEntry = z
  .object({
    id: z.string().uuid(),
    action: z.string(),
    actorId: z.string(),
    actorEmail: z.string().email(),
    targetId: z.string().nullable(),
    targetLabel: z.string().nullable(),
    meta: z.record(z.any()).nullable(),
    createdAt: z.string().datetime(),
  })
  .openapi("SystemLogEntry");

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

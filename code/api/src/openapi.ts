import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  extendZodWithOpenApi,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

// --- Shared schemas ---

const Severity = z.enum(["critical", "high", "medium", "low"]).openapi("Severity");
const InvariantStatus = z
  .enum(["pending", "active", "inactive", "archived"])
  .openapi("InvariantStatus");
const ProtocolResult = z.enum(["passed", "failed", "not-testable"]).openapi("ProtocolResult");

const Invariant = z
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

const ProtocolEntry = z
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

const ErrorResponse = z
  .object({
    error: z.string(),
    details: z.array(z.object({ message: z.string() })).optional(),
  })
  .openapi("ErrorResponse");

// --- Security ---

const bearerAuth = registry.registerComponent("securitySchemes", "BearerToken", {
  type: "http",
  scheme: "bearer",
  description: "System token (API key) for service-to-service access",
});

const cookieAuth = registry.registerComponent("securitySchemes", "SessionCookie", {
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

// --- Invariants ---

registry.registerPath({
  method: "post",
  path: "/api/v1/invariants",
  summary: "Create invariant",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            title: z.string().min(1),
            statement: z.string().min(1),
            severity: Severity,
            assertion: z.string().min(1),
            failureIndicator: z.string().min(1),
            referenceUrl: z.string().url(),
            precondition: z.string().optional(),
            verificationHint: z.string().optional(),
            notes: z.string().optional(),
            labels: z.record(z.string()).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: "Invariant created",
      content: { "application/json": { schema: Invariant } },
    },
    400: {
      description: "Validation failed",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/invariants",
  summary: "List invariants",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    query: z.object({
      status: InvariantStatus.optional(),
      severity: Severity.optional(),
      lastResult: ProtocolResult.optional(),
      notTestedSinceDays: z.string().optional(),
      q: z.string().optional(),
      limit: z.string().optional(),
      offset: z.string().optional(),
    }),
  },
  responses: {
    200: {
      description: "Paginated invariant list",
      content: {
        "application/json": {
          schema: z.object({
            data: z.array(Invariant),
            limit: z.number(),
            offset: z.number(),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/invariants/{id}",
  summary: "Get invariant by ID",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "Invariant found",
      content: { "application/json": { schema: Invariant } },
    },
    404: {
      description: "Not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/invariants/{id}",
  summary: "Update invariant fields",
  description: "Updates mutable fields. Status changes use the /status endpoint.",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        "application/json": {
          schema: z.object({
            title: z.string().min(1).optional(),
            statement: z.string().min(1).optional(),
            severity: Severity.optional(),
            assertion: z.string().min(1).optional(),
            failureIndicator: z.string().min(1).optional(),
            referenceUrl: z.string().url().optional(),
            precondition: z.string().optional(),
            verificationHint: z.string().optional(),
            labels: z.record(z.string()).optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Updated invariant",
      content: { "application/json": { schema: Invariant } },
    },
    404: {
      description: "Not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
    409: {
      description: "Cannot edit archived invariant",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/invariants/{id}/status",
  summary: "Transition invariant status",
  description: "Human-in-the-loop status transition (requires session, not API token alone).",
  security: [{ [cookieAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        "application/json": {
          schema: z.object({
            status: InvariantStatus,
            comment: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Status transitioned",
      content: { "application/json": { schema: Invariant } },
    },
    409: {
      description: "Invalid transition",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

// --- Protocol ---

registry.registerPath({
  method: "post",
  path: "/api/v1/protocol",
  summary: "Create protocol entry",
  description:
    "Append-only verification result. Notes required when result is failed/not-testable.",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            invariantId: z.string().min(1),
            result: ProtocolResult,
            agent: z.string().optional(),
            sessionId: z.string().optional(),
            release: z.string().optional(),
            notes: z.string().optional(),
            context: z.record(z.string()).optional(),
            summary: z.string().optional(),
            attachments: z
              .array(
                z.object({
                  url: z.string(),
                  type: z.enum(["image", "video", "log", "other"]),
                  name: z.string().optional(),
                  sizeBytes: z.number().optional(),
                }),
              )
              .optional(),
            labels: z.record(z.string()).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: "Protocol entry created",
      content: { "application/json": { schema: ProtocolEntry } },
    },
    400: {
      description: "Validation failed",
      content: { "application/json": { schema: ErrorResponse } },
    },
    404: {
      description: "Invariant not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/protocol",
  summary: "List protocol entries",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    query: z.object({
      invariantId: z.string().optional(),
      result: ProtocolResult.optional(),
      sessionId: z.string().optional(),
      release: z.string().optional(),
      testedAfter: z.string().optional(),
      testedBefore: z.string().optional(),
      limit: z.string().optional(),
      offset: z.string().optional(),
    }),
  },
  responses: {
    200: {
      description: "Paginated protocol list",
      content: {
        "application/json": {
          schema: z.object({
            data: z.array(ProtocolEntry),
            limit: z.number(),
            offset: z.number(),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/protocol/{id}",
  summary: "Get protocol entry by ID",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "Protocol entry found",
      content: { "application/json": { schema: ProtocolEntry } },
    },
    404: {
      description: "Not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

// --- Auth ---

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/login",
  summary: "Login with email and password",
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            email: z.string().email(),
            password: z.string().min(1),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Login successful, session cookie set",
      content: {
        "application/json": {
          schema: z.object({
            id: z.string(),
            email: z.string().email(),
            role: z.enum(["admin", "user"]),
          }),
        },
      },
    },
    401: {
      description: "Invalid credentials",
      content: { "application/json": { schema: ErrorResponse } },
    },
    423: {
      description: "Account locked",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/logout",
  summary: "Logout (clears session cookie)",
  responses: {
    200: {
      description: "Logged out",
      content: { "application/json": { schema: z.object({ ok: z.literal(true) }) } },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/invite/{token}",
  summary: "Redeem invite and set password",
  request: {
    params: z.object({ token: z.string() }),
    body: {
      content: {
        "application/json": {
          schema: z.object({
            password: z.string().min(10),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: "Account created",
      content: {
        "application/json": {
          schema: z.object({
            id: z.string(),
            email: z.string().email(),
            role: z.enum(["admin", "user"]),
          }),
        },
      },
    },
    410: {
      description: "Invite invalid, used, or expired",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/auth/password",
  summary: "Change own password",
  security: [{ [cookieAuth.name]: [] }],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            currentPassword: z.string().min(1),
            newPassword: z.string().min(10),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Password changed",
      content: { "application/json": { schema: z.object({ ok: z.literal(true) }) } },
    },
    401: {
      description: "Current password incorrect",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/reset/{token}",
  summary: "Redeem password reset token",
  request: {
    params: z.object({ token: z.string() }),
    body: {
      content: {
        "application/json": {
          schema: z.object({ password: z.string().min(10) }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Password reset successful",
      content: { "application/json": { schema: z.object({ ok: z.literal(true) }) } },
    },
    410: {
      description: "Token invalid, used, or expired",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

// --- Admin ---

registry.registerPath({
  method: "post",
  path: "/api/v1/admin/invites",
  summary: "Create invite",
  security: [{ [cookieAuth.name]: [] }],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({ email: z.string().email() }),
        },
      },
    },
  },
  responses: {
    201: {
      description: "Invite created",
      content: {
        "application/json": {
          schema: z.object({
            id: z.string(),
            email: z.string().email(),
            token: z.string(),
            expiresAt: z.string().datetime(),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/admin/tokens",
  summary: "Create system token",
  security: [{ [cookieAuth.name]: [] }],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            name: z.string().min(1),
            expiresIn: z.number().positive().optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: "Token created (value shown once)",
      content: {
        "application/json": {
          schema: z.object({
            id: z.string(),
            name: z.string(),
            token: z.string(),
            expiresAt: z.string().nullable(),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/admin/tokens",
  summary: "List system tokens",
  security: [{ [cookieAuth.name]: [] }],
  responses: {
    200: {
      description: "Token list (without secret values)",
      content: {
        "application/json": {
          schema: z.array(
            z.object({
              id: z.string(),
              name: z.string(),
              createdBy: z.string(),
              expiresAt: z.string().nullable(),
              revokedAt: z.string().nullable(),
              createdAt: z.string().datetime(),
            }),
          ),
        },
      },
    },
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/v1/admin/tokens/{id}",
  summary: "Revoke system token",
  security: [{ [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "Token revoked",
      content: { "application/json": { schema: z.object({ ok: z.literal(true) }) } },
    },
    404: {
      description: "Token not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/admin/users",
  summary: "List users",
  security: [{ [cookieAuth.name]: [] }],
  responses: {
    200: {
      description: "User list",
      content: {
        "application/json": {
          schema: z.array(
            z.object({
              id: z.string(),
              email: z.string().email(),
              role: z.enum(["admin", "user"]),
              status: z.enum(["active", "locked"]),
              createdAt: z.string().datetime(),
              lastLoginAt: z.string().nullable(),
            }),
          ),
        },
      },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/admin/users/{id}/reset",
  summary: "Generate password reset link for user",
  security: [{ [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    201: {
      description: "Reset token generated (15 min TTL)",
      content: {
        "application/json": {
          schema: z.object({
            token: z.string(),
            expiresAt: z.string().datetime(),
            email: z.string().email(),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/admin/users/{id}/lock",
  summary: "Lock user account",
  security: [{ [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "User locked",
      content: { "application/json": { schema: z.object({ ok: z.literal(true) }) } },
    },
    409: {
      description: "Cannot lock own account or initial admin",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/admin/users/{id}/unlock",
  summary: "Unlock user account",
  security: [{ [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "User unlocked",
      content: { "application/json": { schema: z.object({ ok: z.literal(true) }) } },
    },
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/v1/admin/users/{id}",
  summary: "Delete user (DSGVO Art. 17 — anonymizes references)",
  security: [{ [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "User deleted, references anonymized",
      content: { "application/json": { schema: z.object({ ok: z.literal(true) }) } },
    },
    409: {
      description: "Cannot delete initial admin",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

const SystemLogEntry = z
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

registry.registerPath({
  method: "get",
  path: "/api/v1/admin/system-log",
  summary: "Get system audit log",
  description: "Retrieve security-relevant audit logs (admin access only).",
  security: [{ [cookieAuth.name]: [] }],
  request: {
    query: z.object({
      limit: z.string().optional(),
      offset: z.string().optional(),
      action: z.string().optional(),
      actorEmail: z.string().optional(),
    }),
  },
  responses: {
    200: {
      description: "Audit log list",
      content: {
        "application/json": {
          schema: z.object({
            data: z.array(SystemLogEntry),
            meta: z.object({
              total: z.number(),
              limit: z.number(),
              offset: z.number(),
              page: z.number(),
              totalPages: z.number(),
            }),
          }),
        },
      },
    },
    403: {
      description: "Forbidden — admin only",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

// --- Generate ---

const generator = new OpenApiGeneratorV3(registry.definitions);

export const openApiDocument = generator.generateDocument({
  openapi: "3.0.3",
  info: {
    title: "Invariants System API",
    version: "0.1.0",
    description:
      "REST API for managing quality invariants and their verification protocol. " +
      "Invariants are structured quality assertions; protocol entries are append-only verification results.",
  },
  servers: [{ url: "http://localhost:3000", description: "Local development" }],
});

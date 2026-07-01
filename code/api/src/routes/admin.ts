import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin } from "../middleware/auth.middleware.js";
import { userService } from "../services/user.service.js";
import { auditService } from "../services/audit.service.js";
import { handleRouteError } from "./error-handler.js";
import { registry, ErrorResponse, SystemLogEntry, cookieAuth } from "../openapi/registry.js";

const app = new Hono();

// All admin routes require admin role
app.use("/*", requireAdmin);

const createInviteSchema = z.object({
  email: z.string().email(),
});

const createTokenSchema = z.object({
  name: z.string().min(1),
  expiresIn: z.number().positive().optional(),
});

const systemLogQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  action: z.string().optional(),
  actorEmail: z.string().optional(),
});

// POST /api/v1/admin/invites
app.post("/invites", async (c) => {
  const body = await c.req.json();
  const parsed = createInviteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  const auth = c.get("auth");
  try {
    const invite = await userService.createInvite(parsed.data.email, auth);
    return c.json(invite, 201);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to create invite");
  }
});

// POST /api/v1/admin/tokens
app.post("/tokens", async (c) => {
  const body = await c.req.json();
  const parsed = createTokenSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  const auth = c.get("auth");
  try {
    const token = await userService.createToken(parsed.data.name, parsed.data.expiresIn, auth);
    return c.json(token, 201);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to create token");
  }
});

// GET /api/v1/admin/tokens
app.get("/tokens", async (c) => {
  const tokens = await userService.listTokens();
  return c.json(tokens);
});

// DELETE /api/v1/admin/tokens/:id
app.delete("/tokens/:id", async (c) => {
  const id = c.req.param("id");
  const auth = c.get("auth");
  try {
    await userService.revokeToken(id, auth);
    return c.json({ ok: true });
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to revoke token");
  }
});

// GET /api/v1/admin/users
app.get("/users", async (c) => {
  const allUsers = await userService.listUsers();
  return c.json(allUsers);
});

// POST /api/v1/admin/users/:id/reset — generate password reset link
app.post("/users/:id/reset", async (c) => {
  const id = c.req.param("id");
  const auth = c.get("auth");
  try {
    const reset = await userService.createPasswordReset(id, auth);
    return c.json(reset, 201);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to create reset token");
  }
});

// PATCH /api/v1/admin/users/:id/lock
app.patch("/users/:id/lock", async (c) => {
  const id = c.req.param("id");
  const auth = c.get("auth");
  try {
    await userService.lockUser(id, auth);
    return c.json({ ok: true });
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to lock user");
  }
});

// PATCH /api/v1/admin/users/:id/unlock
app.patch("/users/:id/unlock", async (c) => {
  const id = c.req.param("id");
  const auth = c.get("auth");
  try {
    await userService.unlockUser(id, auth);
    return c.json({ ok: true });
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to unlock user");
  }
});

// DELETE /api/v1/admin/users/:id
app.delete("/users/:id", async (c) => {
  const id = c.req.param("id");
  const auth = c.get("auth");
  try {
    await userService.deleteUser(id, auth);
    return c.json({ ok: true });
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to delete user");
  }
});

// GET /api/v1/admin/system-log
app.get("/system-log", async (c) => {
  const raw = c.req.query();
  const parsed = systemLogQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: "Invalid query parameters", details: parsed.error.issues }, 400);
  }

  const limit = parsed.data.limit ?? 50;
  const offset = parsed.data.offset ?? 0;
  const { action, actorEmail } = parsed.data;

  const { data, total } = await auditService.getAuditTrail({ action, actorEmail }, limit, offset);
  const page = Math.floor(offset / limit) + 1;
  const totalPages = Math.ceil(total / limit);

  return c.json({ data, meta: { total, limit, offset, page, totalPages } });
});

// Method not allowed checks (INV-COMPL-008)
app.all("/system-log", (c) => {
  return c.json({ error: "Method not allowed — system log is append-only" }, 405);
});
app.all("/system-log/:id", (c) => {
  if (c.req.method === "GET") {
    return c.json({ error: "Not Found" }, 404);
  }
  return c.json({ error: "Method not allowed — system log is append-only" }, 405);
});

// --- OpenAPI registrations ---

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

export default app;

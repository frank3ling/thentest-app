import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin } from "../middleware/auth.middleware.js";
import { userService } from "../services/user.service.js";
import { handleRouteError } from "./error-handler.js";
import { registry, ErrorResponse, cookieAuth } from "../openapi/registry.js";

const app = new Hono();

// All admin routes require admin role
app.use("/*", requireAdmin);

const createInviteSchema = z.object({
  email: z.string().email(),
});

const createTokenSchema = z.object({
  name: z.string().min(1),
  // Days. The upper bound (100 years) keeps the expiry a valid date; larger values made the
  // date conversion throw and the request end in 500.
  expiresIn: z.number().positive().max(36500).optional(),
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

// POST /api/v1/admin/tokens/:id/rotate
app.post("/tokens/:id/rotate", async (c) => {
  const id = c.req.param("id");
  const auth = c.get("auth");
  try {
    const result = await userService.rotateToken(id, auth);
    return c.json(result, 201);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to rotate token");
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

// DELETE /api/v1/admin/users/:id/sessions — log the user out everywhere (F-API-098)
app.delete("/users/:id/sessions", async (c) => {
  const id = c.req.param("id");
  const auth = c.get("auth");
  try {
    await userService.logoutAllSessions(id, auth);
    return c.json({ ok: true });
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to revoke user sessions");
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
            expiresIn: z.number().positive().max(36500).optional(),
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
              lastUsedAt: z.string().nullable(),
              previousTokenSuffix: z.string().nullable(),
              previousExpiresAt: z.string().nullable(),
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
  method: "post",
  path: "/api/v1/admin/tokens/{id}/rotate",
  summary: "Rotate system token (new secret, grace period for the old one)",
  security: [{ [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    201: {
      description: "Token rotated (new value shown once)",
      content: {
        "application/json": {
          schema: z.object({
            id: z.string(),
            name: z.string(),
            token: z.string(),
            previousExpiresAt: z.string().datetime(),
          }),
        },
      },
    },
    404: {
      description: "Token not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
    409: {
      description: "Token is revoked and cannot be rotated",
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
              isInitialAdmin: z.boolean(),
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
    409: {
      description: "Cannot reset initial admin",
      content: { "application/json": { schema: ErrorResponse } },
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
  path: "/api/v1/admin/users/{id}/sessions",
  summary: "Revoke all of a user's active sessions (log out everywhere)",
  security: [{ [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "All sessions revoked",
      content: { "application/json": { schema: z.object({ ok: z.literal(true) }) } },
    },
    404: {
      description: "User not found",
      content: { "application/json": { schema: ErrorResponse } },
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

export default app;

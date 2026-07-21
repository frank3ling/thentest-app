import { Hono } from "hono";
import { z } from "zod";
import { setCookie, deleteCookie } from "hono/cookie";
import { authMiddleware, getClientIp } from "../middleware/auth.middleware.js";
import { rateLimit } from "../middleware/rate-limit.middleware.js";
import { authService } from "../services/auth.service.js";
import { userRepository } from "../repositories/user.repository.js";
import { handleRouteError } from "./error-handler.js";
import { registry, ErrorResponse, cookieAuth } from "../openapi/registry.js";

const app = new Hono();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(10),
});

const inviteRedeemSchema = z.object({
  password: z.string().min(10, "Password must be at least 10 characters"),
  email: z.string().email("Invalid email address").optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10, "Password must be at least 10 characters"),
});

const resetRedeemSchema = z.object({
  password: z.string().min(10, "Password must be at least 10 characters"),
});

// POST /api/v1/auth/login
app.post("/login", rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }), async (c) => {
  const body = await c.req.json();
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  try {
    const { user, token } = await authService.login(parsed.data.email, parsed.data.password);

    setCookie(c, "session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "Strict",
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });

    return c.json(user);
  } catch (e: any) {
    if (e.message === "Invalid credentials") {
      return c.json({ error: "Invalid credentials" }, 401);
    }
    if (e.message === "Account locked by administrator") {
      return c.json({ error: "Account locked by administrator" }, 423);
    }
    if (e.message === "Account locked") {
      if (e.retryAfter) {
        c.header("Retry-After", String(e.retryAfter));
      }
      return c.json({ error: "Account locked" }, 423);
    }
    // Unexpected errors go through the central handler (logs, generic 500) rather
    // than echoing e.message to the client (F-API-113).
    return handleRouteError(c, e, "Authentication failed");
  }
});

// GET /api/v1/auth/me (session check — REQ-UI-024)
app.get("/me", authMiddleware, async (c) => {
  const auth = c.get("auth");
  const user = await userRepository.findById(auth.userId);
  if (!user) {
    return c.json({ error: "User not found" }, 401);
  }
  return c.json({ id: user.id, email: user.email, role: user.role });
});

// POST /api/v1/auth/logout
app.post("/logout", (c) => {
  deleteCookie(c, "session", { path: "/" });
  return c.json({ ok: true });
});

// GET /api/v1/auth/invite/:token
app.get("/invite/:token", async (c) => {
  const token = c.req.param("token");
  try {
    const invite = await authService.getInvite(token);
    return c.json(invite);
  } catch (e: any) {
    return c.json({ error: e.message || "Invalid invite" }, 410);
  }
});

// POST /api/v1/auth/invite/:token
app.post("/invite/:token", rateLimit({ windowMs: 15 * 60 * 1000, max: 15 }), async (c) => {
  const token = c.req.param("token");
  const body = await c.req.json();
  const parsed = inviteRedeemSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  try {
    const user = await authService.redeemInvite(token, parsed.data.password, parsed.data.email);
    return c.json(user, 201);
  } catch (e: any) {
    if (e.statusCode === 409) {
      return c.json({ error: e.message }, 409);
    }
    return c.json({ error: e.message || "Invite redemption failed" }, 410);
  }
});

// PATCH /api/v1/auth/password (requires session)
app.patch("/password", authMiddleware, async (c) => {
  const auth = c.get("auth");
  if (auth.type !== "session") {
    return c.json({ error: "Session required" }, 403);
  }

  const body = await c.req.json();
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  try {
    await authService.changePassword(
      auth.userId,
      parsed.data.currentPassword,
      parsed.data.newPassword,
      auth,
    );
    return c.json({ ok: true });
  } catch (e: any) {
    if (e.statusCode === 404) {
      return c.json({ error: e.message }, 404);
    }
    if (e.statusCode === 401) {
      return c.json({ error: e.message }, 401);
    }
    return c.json({ error: e.message || "Failed to change password" }, 400);
  }
});

// GET /api/v1/auth/reset/:token (public — verify a reset link)
app.get("/reset/:token", async (c) => {
  const token = c.req.param("token");
  try {
    const reset = await authService.getReset(token);
    return c.json(reset);
  } catch (e: any) {
    return c.json({ error: e.message || "Invalid or expired reset token" }, 410);
  }
});

// POST /api/v1/auth/reset/:token (public — redeem a reset link)
app.post("/reset/:token", rateLimit({ windowMs: 15 * 60 * 1000, max: 15 }), async (c) => {
  const token = c.req.param("token");
  const body = await c.req.json();
  const parsed = resetRedeemSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  try {
    const ipAddress = getClientIp(c);
    await authService.redeemReset(token, parsed.data.password, ipAddress);
    return c.json({ ok: true });
  } catch (e: any) {
    return c.json({ error: e.message || "Reset token redemption failed" }, 410);
  }
});

// --- OpenAPI registrations ---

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
  method: "get",
  path: "/api/v1/auth/me",
  summary: "Current session identity",
  security: [{ [cookieAuth.name]: [] }],
  responses: {
    200: {
      description: "Authenticated user",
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
      description: "Not authenticated",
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

export default app;

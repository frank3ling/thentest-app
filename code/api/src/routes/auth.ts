import { Hono } from "hono";
import { z } from "zod";
import { setCookie, deleteCookie } from "hono/cookie";
import { authMiddleware, getClientIp } from "../middleware/auth.js";
import { authService } from "../services/auth.service.js";
import { userRepository } from "../repositories/user.repository.js";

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
app.post("/login", async (c) => {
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
    return c.json({ error: e.message || "Authentication failed" }, 401);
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
app.post("/invite/:token", async (c) => {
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
app.post("/reset/:token", async (c) => {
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

export default app;

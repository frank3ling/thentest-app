import { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { jwtVerify } from "jose";
import { createHash } from "crypto";
import { eq, and, isNull } from "drizzle-orm";
import { db } from "../persistence/db.js";
import { systemTokens, users } from "../persistence/tables.js";
import { getJwtSecret } from "../services/jwt.service.js";

export interface AuthContext {
  userId: string;
  role: "admin" | "user";
  source: "human" | "ai";
  type: "session" | "system-token";
  ipAddress: string | null;
}

export function getClientIp(c: any): string | null {
  const forwarded = c.req.header("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  const conn = c.env?.incoming?.socket?.remoteAddress;
  return conn || null;
}

declare module "hono" {
  interface ContextVariableMap {
    auth: AuthContext;
  }
}

export const authMiddleware: MiddlewareHandler = async (c, next) => {
  // Try session cookie first
  const sessionCookie = getCookie(c, "session");
  if (sessionCookie) {
    try {
      const secret = getJwtSecret();
      const { payload } = await jwtVerify(sessionCookie, secret, {
        algorithms: ["HS256"],
      });
      if (payload.type !== "session" || !payload.sub || !payload.role) {
        return c.json({ error: "Invalid session" }, 401);
      }

      // Check user is still active (immediate lock enforcement)
      const user = (
        await db
          .select({ status: users.status })
          .from(users)
          .where(eq(users.id, payload.sub))
          .limit(1)
      )[0];
      if (!user || user.status === "locked") {
        return c.json({ error: "Account locked" }, 401);
      }

      c.set("auth", {
        userId: payload.sub,
        role: payload.role as "admin" | "user",
        source: "human",
        type: "session",
        ipAddress: getClientIp(c),
      });
      return next();
    } catch (err) {
      if (!(err instanceof Error) || !err.message.includes("expired")) {
        console.error("[auth] Session verification failed:", err);
      }
      return c.json({ error: "Invalid or expired session" }, 401);
    }
  }

  // Try Bearer token
  const authHeader = c.req.header("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const tokenValue = authHeader.slice(7);
    const tokenHash = createHash("sha256").update(tokenValue).digest("hex");

    const token = (
      await db
        .select()
        .from(systemTokens)
        .where(and(eq(systemTokens.tokenHash, tokenHash), isNull(systemTokens.revokedAt)))
        .limit(1)
    )[0];

    if (!token) {
      return c.json({ error: "Invalid token" }, 401);
    }

    if (token.expiresAt && new Date(token.expiresAt) < new Date()) {
      return c.json({ error: "Token expired" }, 401);
    }

    // Check if token creator is still active (F-API-057)
    // Note: system tokens survive creator deletion, in which case createdBy is "[deleted]" (INV-AUTH-009)
    if (token.createdBy !== "[deleted]") {
      const creator = (
        await db
          .select({ status: users.status })
          .from(users)
          .where(eq(users.id, token.createdBy))
          .limit(1)
      )[0];
      if (!creator || creator.status === "locked") {
        return c.json({ error: "Token creator is locked" }, 401);
      }
    }

    c.set("auth", {
      userId: `token:${token.id}`,
      role: "user",
      source: "ai",
      type: "system-token",
      ipAddress: getClientIp(c),
    });
    return next();
  }

  return c.json({ error: "Authentication required" }, 401);
};

export const requireAdmin: MiddlewareHandler = async (c, next) => {
  const auth = c.get("auth");
  if (auth.role !== "admin") {
    return c.json({ error: "Admin access required" }, 403);
  }
  await next();
};

export const requireSession: MiddlewareHandler = async (c, next) => {
  const auth = c.get("auth");
  if (auth.type !== "session") {
    return c.json({ error: "Status transitions require user session" }, 403);
  }
  await next();
};

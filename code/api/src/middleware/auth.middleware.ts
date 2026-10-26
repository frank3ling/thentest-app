import { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { jwtVerify, errors } from "jose";
import { userRepository } from "../repositories/user.repository.js";
import { verifySystemToken } from "../services/auth.utils.js";
import { getJwtSecret } from "../services/jwt.service.js";

export interface AuthContext {
  userId: string;
  role?: "admin" | "user" | "mcp";
  source: "human" | "ai";
  type: "session" | "system-token" | "mcp";
  ipAddress?: string | null;
}

export function getClientIp(c: any): string | null {
  // Only trust X-Forwarded-For behind a proxy we control (F-API-102); otherwise
  // any client could spoof the IP recorded in the audit trail. Set TRUST_PROXY=true
  // when the app runs behind a reverse proxy / load balancer.
  if (process.env.TRUST_PROXY === "true") {
    const forwarded = c.req.header("x-forwarded-for");
    if (forwarded) {
      return forwarded.split(",")[0].trim();
    }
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
      const user = await userRepository.findById(payload.sub);
      if (!user || user.status === "locked") {
        return c.json({ error: "Account locked" }, 401);
      }

      // Reject sessions issued before a password change/reset or admin logout-all
      // (F-API-098). Tokens minted before the bump carry an older sessionVersion.
      if ((payload.sessionVersion ?? 0) !== user.sessionVersion) {
        return c.json({ error: "Session invalidated" }, 401);
      }

      c.set("auth", {
        userId: payload.sub,
        // Use the role from the DB record, not the (possibly stale) JWT claim, so
        // role changes take effect immediately rather than after token expiry (F-API-103).
        role: user.role as "admin" | "user",
        source: "human",
        type: "session",
        ipAddress: getClientIp(c),
      });
      return next();
    } catch (err) {
      // An expired session is routine, not a failure worth logging. jose's message for it
      // ('"exp" claim timestamp check failed') never contains "expired" — check the class.
      if (!(err instanceof errors.JWTExpired)) {
        console.error("[auth] Session verification failed:", err);
      }
      return c.json({ error: "Invalid or expired session" }, 401);
    }
  }

  // Try Bearer token
  const authHeader = c.req.header("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const tokenValue = authHeader.slice(7);
    try {
      const token = await verifySystemToken(tokenValue);
      c.set("auth", {
        userId: `token:${token.id}`,
        role: "user",
        source: "ai",
        type: "system-token",
        ipAddress: getClientIp(c),
      });
      return next();
    } catch (err: any) {
      return c.json({ error: err.message || "Invalid token" }, err.statusCode || 401);
    }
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

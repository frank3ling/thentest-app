import { isIP } from "node:net";
import { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { jwtVerify, errors } from "jose";
import { verifySystemToken } from "../services/auth.utils.js";
import { checkSessionUser } from "../services/auth.service.js";
import { getJwtSecret } from "../services/jwt.service.js";
import { isKnownError } from "../routes/error-handler.js";

import type { AuthContext } from "../auth-context.js";
export type { AuthContext };

export function getClientIp(c: any): string | null {
  // Only trust X-Forwarded-For behind a proxy we control (F-API-102); otherwise
  // any client could spoof the IP recorded in the audit trail. Set TRUST_PROXY=true
  // when the app runs behind a reverse proxy / load balancer.
  // The rightmost entry is the one our proxy appended; everything left of it is
  // client-controlled (INV-AUTH-026). An entry that is no IP address counts as absent
  // (INV-AUTH-027), so free text never becomes a rate-limit key or an audit-log address.
  if (process.env.TRUST_PROXY === "true") {
    const forwarded = c.req.header("x-forwarded-for");
    const last = forwarded?.split(",").at(-1)?.trim();
    if (last && isIP(last)) {
      return last;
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

type Ctx = Parameters<MiddlewareHandler>[0];
type Next = Parameters<MiddlewareHandler>[1];

async function authenticateSession(c: Ctx, next: Next, sessionCookie: string) {
  try {
    const secret = getJwtSecret();
    const { payload } = await jwtVerify(sessionCookie, secret, {
      algorithms: ["HS256"],
    });
    const checked = await checkSessionUser(payload);
    if ("error" in checked) {
      return c.json({ error: checked.error }, 401);
    }

    c.set("auth", {
      userId: payload.sub as string,
      role: checked.role,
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

async function authenticateBearer(c: Ctx, next: Next, tokenValue: string) {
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
  } catch (err) {
    // Only known token errors answer with their own status and message; anything else (a
    // database failure) goes to the global error handler: 500 without internal details.
    if (!isKnownError(err)) throw err;
    return c.json({ error: err.message || "Invalid token" }, err.statusCode as 401);
  }
}

export const authMiddleware: MiddlewareHandler = async (c, next) => {
  // Try session cookie first
  const sessionCookie = getCookie(c, "session");
  if (sessionCookie) {
    return authenticateSession(c, next, sessionCookie);
  }

  // Try Bearer token
  const authHeader = c.req.header("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authenticateBearer(c, next, authHeader.slice(7));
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

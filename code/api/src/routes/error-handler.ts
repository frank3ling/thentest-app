import { Context } from "hono";
import { AppError } from "../errors.js";

export function handleRouteError(
  c: Context,
  e: unknown,
  fallbackMessage: string,
  fallbackStatus = 500,
) {
  if (e && typeof e === "object" && "statusCode" in e) {
    const errObj = e as Record<string, any>;
    if (errObj.retryAfter !== undefined) {
      c.header("Retry-After", String(errObj.retryAfter));
    }
    return c.json({ error: errObj.message }, errObj.statusCode as any);
  }
  console.error("[Unexpected API Error]:", e);
  return c.json({ error: fallbackMessage }, fallbackStatus as any);
}

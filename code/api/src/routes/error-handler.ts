import { Context } from "hono";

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

/**
 * A known error carries its own HTTP status (AppError and anything shaped like it). Route catch
 * blocks that map known errors themselves hand everything else to handleRouteError, so an
 * unexpected error never reaches the client with its own message.
 */
export function isKnownError(e: unknown): e is { statusCode: number; message: string } {
  return !!e && typeof e === "object" && "statusCode" in e;
}

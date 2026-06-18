import { Context } from "hono";

export function handleRouteError(
  c: Context,
  e: any,
  fallbackMessage: string,
  fallbackStatus = 500,
) {
  if (e.statusCode) {
    return c.json({ error: e.message }, e.statusCode as any);
  }
  console.error("[Unexpected API Error]:", e);
  return c.json({ error: fallbackMessage }, fallbackStatus as any);
}

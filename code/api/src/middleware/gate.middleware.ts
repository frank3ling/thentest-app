import { MiddlewareHandler } from "hono";
import { licenseService } from "../services/license.service.js";

/**
 * Middleware that rejects requests targeting premium/compliance features
 * if a valid Pro license is not active.
 */
export const requireProLicense: MiddlewareHandler = async (c, next) => {
  if (!licenseService.isFeatureAllowed("pro")) {
    return c.json({ error: "Pro license required. This is a premium capability." }, 403);
  }
  await next();
};

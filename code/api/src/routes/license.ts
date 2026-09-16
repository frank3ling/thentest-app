import { Hono } from "hono";
import { z } from "zod";
import { registry, ErrorResponse, bearerAuth, cookieAuth } from "../openapi/registry.js";
import { getLicenseStatus } from "../services/license.service.js";

const app = new Hono();

app.get("/", async (c) => {
  try {
    const status = await getLicenseStatus();
    return c.json(status);
  } catch (err) {
    console.error("[license] Failed to read license status:", err);
    return c.json({ error: "Failed to read license status" }, 500);
  }
});

// --- OpenAPI registration ---

const LicenseStatusSchema = z.object({
  tier: z.enum(["free", "pro"]),
  licensee: z.string().optional(),
  expiresAt: z.string().optional(),
  invalidLicensePresent: z.boolean().optional(),
});

registry.registerPath({
  method: "get",
  path: "/api/v1/license",
  summary: "Get the current license status",
  description:
    "Returns the active tier (free/pro), derived offline from the configured license file (licensing.md, INV-GATE-002/003/004). No license file or an invalid/expired one degrades to free.",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  responses: {
    200: {
      description: "License status",
      content: { "application/json": { schema: LicenseStatusSchema } },
    },
    500: {
      description: "Failed to read license status",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

export default app;

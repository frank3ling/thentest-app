import { Hono } from "hono";
import { requireSession } from "../middleware/auth.middleware.js";
import { invariantService } from "../services/invariant.service.js";
import { z } from "zod";
import { handleRouteError } from "./error-handler.js";
import { buildPaginationMeta } from "../utils.js";
import {
  registry,
  Severity,
  InvariantStatus,
  ProtocolResult,
  Invariant,
  InvariantListItem,
  ErrorResponse,
  bearerAuth,
  cookieAuth,
  makePaginatedSchema,
} from "../openapi/registry.js";

const app = new Hono();

// referenceUrl is agent-writable and later rendered as <a href> in the admin UI.
// Restrict it to http(s) so stored javascript:/data: schemes cannot become an
// XSS-on-click vector (F-API-099). Defense-in-depth alongside the frontend guard.
const httpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), {
    message: "referenceUrl must be an http(s) URL",
  });

const createSchema = z.object({
  title: z.string().min(1),
  statement: z.string().min(1),
  severity: z.enum(["critical", "high", "medium", "low"]),
  assertion: z.string().min(1),
  failureIndicator: z.string().min(1),
  referenceUrl: httpUrl,
  precondition: z.string().optional(),
  verificationHint: z.string().optional(),
  labels: z.record(z.string(), z.string()).optional(),
});

const updateSchema = z.object({
  title: z.string().min(1).optional(),
  statement: z.string().min(1).optional(),
  severity: z.enum(["critical", "high", "medium", "low"]).optional(),
  assertion: z.string().min(1).optional(),
  failureIndicator: z.string().min(1).optional(),
  referenceUrl: httpUrl.optional(),
  precondition: z.string().optional(),
  verificationHint: z.string().optional(),
  labels: z.record(z.string(), z.string()).optional(),
});

const transitionSchema = z.object({
  status: z.enum(["pending", "active", "inactive", "archived"]),
  comment: z.string().optional(),
});

const listQuerySchema = z.object({
  status: z.enum(["pending", "active", "inactive", "archived"]).optional(),
  severity: z.enum(["critical", "high", "medium", "low"]).optional(),
  lastResult: z.enum(["passed", "failed", "not-testable"]).optional(),
  notTestedSinceDays: z.coerce.number().int().positive().optional(),
  q: z.string().optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

// POST /api/v1/invariants
app.post("/", async (c) => {
  const body = await c.req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  const auth = c.get("auth");
  const { labels, ...fields } = parsed.data;

  try {
    const record = await invariantService.createInvariant(fields, labels, auth);
    return c.json(record, 201);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to create invariant");
  }
});

// GET /api/v1/invariants
app.get("/", async (c) => {
  const raw = c.req.query();
  const parsed = listQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: "Invalid query parameters", details: parsed.error.issues }, 400);
  }

  const { status, severity, lastResult, notTestedSinceDays, q } = parsed.data;
  const limit = parsed.data.limit ?? 50;
  const offset = parsed.data.offset ?? 0;

  // Label filters: query params like labels.aspect=i18n
  const labelFilters: { key: string; value: string }[] = [];
  const queryParams = c.req.queries();
  for (const [param, values] of Object.entries(queryParams)) {
    if (param.startsWith("labels.") && values && values.length > 0) {
      const labelKey = param.slice(7);
      labelFilters.push({ key: labelKey, value: values[0] });
    }
  }

  try {
    const { data, total } = await invariantService.listInvariants(
      {
        status,
        severity,
        lastResult,
        notTestedSinceDays,
        q,
        labelFilters,
      },
      limit,
      offset,
    );
    const meta = buildPaginationMeta(total, limit, offset);
    return c.json({ data, meta });
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to list invariants");
  }
});

// GET /api/v1/invariants/labels — distinct label facets for list filters (F-FE-052).
// Registered before /:id so "labels" is not swallowed by the id matcher.
app.get("/labels", async (c) => {
  try {
    const facets = await invariantService.getLabelFacets();
    return c.json({ facets });
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to load label facets");
  }
});

// GET /api/v1/invariants/:id
app.get("/:id", async (c) => {
  const id = c.req.param("id");
  try {
    const invariant = await invariantService.getInvariant(id);
    if (!invariant) {
      return c.json({ error: "Not found" }, 404);
    }
    return c.json(invariant);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to fetch invariant");
  }
});

// PATCH /api/v1/invariants/:id
app.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();

  // Reject status in body — status changes only via /status endpoint
  if ("status" in body) {
    return c.json(
      { error: "Status cannot be changed via this endpoint. Use PATCH /invariants/:id/status" },
      400,
    );
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  const auth = c.get("auth");
  const { labels, ...fields } = parsed.data;

  try {
    const updated = await invariantService.updateInvariant(id, fields, labels, auth);
    return c.json(updated);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to update invariant");
  }
});

// PATCH /api/v1/invariants/:id/status
app.patch("/:id/status", requireSession, async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const parsed = transitionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  const auth = c.get("auth");
  try {
    const updated = await invariantService.changeStatus(
      id,
      parsed.data.status,
      parsed.data.comment,
      auth,
    );
    return c.json(updated);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to change invariant status");
  }
});

// Method not allowed handlers (F-API-060)
app.all("/:id", (c) => {
  const allowed = ["GET", "PATCH"];
  if (!allowed.includes(c.req.method)) {
    c.header("Allow", allowed.join(", "));
    // Invariants are never hard-deleted; guide clients to archiving (F-API-144, INV-MGMT-005).
    const hint =
      c.req.method === "DELETE"
        ? "Invariants cannot be deleted — archive it instead via PATCH /invariants/:id/status."
        : "Method not allowed on invariant item";
    return c.json({ error: hint }, 405);
  }
  return c.json({ error: "Not Found" }, 404);
});

app.all("/", (c) => {
  const allowed = ["GET", "POST"];
  if (!allowed.includes(c.req.method)) {
    c.header("Allow", allowed.join(", "));
    return c.json({ error: "Method not allowed on invariants collection" }, 405);
  }
  return c.json({ error: "Not Found" }, 404);
});

// --- OpenAPI registrations ---

registry.registerPath({
  method: "post",
  path: "/api/v1/invariants",
  summary: "Create invariant",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            title: z.string().min(1),
            statement: z.string().min(1),
            severity: Severity,
            assertion: z.string().min(1),
            failureIndicator: z.string().min(1),
            referenceUrl: httpUrl,
            precondition: z.string().optional(),
            verificationHint: z.string().optional(),
            labels: z.record(z.string(), z.string()).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: "Invariant created",
      content: { "application/json": { schema: Invariant } },
    },
    400: {
      description: "Validation failed",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/invariants",
  summary: "List invariants",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    query: z.object({
      status: InvariantStatus.optional(),
      severity: Severity.optional(),
      lastResult: ProtocolResult.optional(),
      notTestedSinceDays: z.string().optional(),
      q: z.string().optional(),
      limit: z.string().optional(),
      offset: z.string().optional(),
    }),
  },
  responses: {
    200: {
      description: "Paginated invariant list",
      content: {
        "application/json": {
          schema: makePaginatedSchema(InvariantListItem),
        },
      },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/invariants/labels",
  summary: "Distinct label facets across all invariants",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  responses: {
    200: {
      description: "Map of label key to its distinct values",
      content: {
        "application/json": {
          schema: z.object({ facets: z.record(z.string(), z.array(z.string())) }),
        },
      },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/invariants/{id}",
  summary: "Get invariant by ID",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "Invariant found",
      content: { "application/json": { schema: Invariant } },
    },
    404: {
      description: "Not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/invariants/{id}",
  summary: "Update invariant fields",
  description: "Updates mutable fields. Status changes use the /status endpoint.",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        "application/json": {
          schema: z.object({
            title: z.string().min(1).optional(),
            statement: z.string().min(1).optional(),
            severity: Severity.optional(),
            assertion: z.string().min(1).optional(),
            failureIndicator: z.string().min(1).optional(),
            referenceUrl: httpUrl.optional(),
            precondition: z.string().optional(),
            verificationHint: z.string().optional(),
            labels: z.record(z.string(), z.string()).optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Updated invariant",
      content: { "application/json": { schema: Invariant } },
    },
    404: {
      description: "Not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
    409: {
      description: "Cannot edit archived invariant",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/invariants/{id}/status",
  summary: "Transition invariant status",
  description: "Human-in-the-loop status transition (requires session, not API token alone).",
  security: [{ [cookieAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        "application/json": {
          schema: z.object({
            status: InvariantStatus,
            comment: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Status transitioned",
      content: { "application/json": { schema: Invariant } },
    },
    409: {
      description: "Invalid transition",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

export default app;

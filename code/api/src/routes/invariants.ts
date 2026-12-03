import { Hono } from "hono";
import { requireSession } from "../middleware/auth.middleware.js";
import { invariantService } from "../services/invariant.service.js";
import { z } from "zod";
import { handleRouteError } from "./error-handler.js";
import { buildPaginationMeta } from "../utils.js";
import { createInvariantSchema, updateInvariantSchema } from "../schemas/invariant.js";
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

// Only `status`: any other field is rejected (INV-MGMT-010). Used for validation and for the
// OpenAPI document below, so both stay the same schema.
const transitionSchema = z
  .object({
    status: InvariantStatus,
  })
  .strict();

const listQuerySchema = z.object({
  status: z.enum(["pending", "active", "inactive", "archived"]).optional(),
  severity: z.enum(["critical", "high", "medium", "low"]).optional(),
  lastResult: z.enum(["passed", "failed", "not-testable"]).optional(),
  notTestedSinceDays: z.coerce.number().int().positive().optional(),
  q: z.string().optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

// GET /labels: optional status limits the facets to that status (INV-MGMT-012, PR-141).
const labelFacetsQuerySchema = z.object({
  status: listQuerySchema.shape.status,
});

// POST /api/v1/invariants
app.post("/", async (c) => {
  const body = await c.req.json();
  const parsed = createInvariantSchema.safeParse(body);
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
  const parsed = labelFacetsQuerySchema.safeParse(c.req.query());
  if (!parsed.success) {
    return c.json({ error: "Invalid query parameters", details: parsed.error.issues }, 400);
  }
  try {
    const facets = await invariantService.getLabelFacets(parsed.data.status);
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

  // Reject status in body — status changes only via /status endpoint. A body that is not an
  // object (null, a number) falls through to the schema check, which answers 400.
  if (typeof body === "object" && body !== null && "status" in body) {
    return c.json(
      { error: "Status cannot be changed via this endpoint. Use PATCH /invariants/:id/status" },
      400,
    );
  }

  const parsed = updateInvariantSchema.safeParse(body);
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
    const updated = await invariantService.changeStatus(id, parsed.data.status, auth);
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
          schema: createInvariantSchema,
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
  description:
    "Filter by label: `labels.<key>=<value>` (any label key, repeatable for several keys; all must match).",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    query: z.object({
      status: InvariantStatus.optional(),
      severity: Severity.optional(),
      lastResult: ProtocolResult.optional(),
      notTestedSinceDays: z.number().int().min(1).optional(),
      q: z.string().optional(),
      limit: z.number().int().min(1).max(200).optional(),
      offset: z.number().int().min(0).optional(),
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
  summary: "Distinct label facets, optionally limited to one status",
  description:
    "Every label key in use with its distinct values. With `status`, only labels of invariants in that status.",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    query: z.object({ status: InvariantStatus.optional() }),
  },
  responses: {
    400: { description: "Unknown status" },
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
          schema: updateInvariantSchema,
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
          schema: transitionSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Status transitioned",
      content: { "application/json": { schema: Invariant } },
    },
    400: {
      description: "Validation failed (only `status` is accepted)",
      content: { "application/json": { schema: ErrorResponse } },
    },
    403: {
      description: "No human session (API tokens cannot change the status)",
      content: { "application/json": { schema: ErrorResponse } },
    },
    404: {
      description: "Invariant not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
    409: {
      description: "Invalid transition",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

export default app;

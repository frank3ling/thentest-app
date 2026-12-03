import { Hono } from "hono";
import { z } from "zod";
import { protocolService } from "../services/protocol.service.js";
import { handleRouteError } from "./error-handler.js";
import { buildPaginationMeta } from "../utils.js";
import { createProtocolSchema, protocolEntryFields } from "../schemas/protocol.js";
import {
  registry,
  ProtocolResult,
  ProtocolEntry,
  ProtocolListItem,
  Severity,
  ErrorResponse,
  bearerAuth,
  cookieAuth,
  makePaginatedSchema,
} from "../openapi/registry.js";

const app = new Hono();

// protocol-logging.md: an ISO date (00:00 UTC of that day) or a date-time with Z or an offset.
// Normalized to UTC ISO, the format testedAt is stored in, so the text comparison is correct.
const isoDateOrTime = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((value) => new Date(value.length === 10 ? `${value}T00:00:00Z` : value).toISOString());

const listQuerySchema = z.object({
  invariantId: z.string().optional(),
  result: z.enum(["passed", "failed", "not-testable"]).optional(),
  severity: z.enum(["critical", "high", "medium", "low"]).optional(),
  sessionId: z.string().optional(),
  release: z.string().optional(),
  testedAfter: isoDateOrTime.optional(),
  testedBefore: isoDateOrTime.optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

// POST /api/v1/protocol
app.post("/", async (c) => {
  const body = await c.req.json();
  const parsed = createProtocolSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  const auth = c.get("auth");
  try {
    const record = await protocolService.createProtocolEntry(parsed.data, auth);
    return c.json(record, 201);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to create protocol entry");
  }
});

// GET /api/v1/protocol
app.get("/", async (c) => {
  const raw = c.req.query();
  const parsed = listQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: "Invalid query parameters", details: parsed.error.issues }, 400);
  }

  const { invariantId, result, severity, sessionId, release, testedAfter, testedBefore } =
    parsed.data;
  const limit = parsed.data.limit ?? 50;
  const offset = parsed.data.offset ?? 0;

  // Add exists-based label filtering
  const labelFilters: Array<{ key: string; value: string }> = [];
  for (const [key, val] of Object.entries(raw)) {
    if (key.startsWith("labels.")) {
      labelFilters.push({ key: key.slice(7), value: val as string });
    }
  }

  try {
    const { data, total } = await protocolService.listProtocolEntries(
      {
        invariantId,
        result,
        severity,
        testedAfter,
        testedBefore,
        labelFilters,
        sessionId,
        release,
      },
      limit,
      offset,
    );
    const meta = buildPaginationMeta(total, limit, offset);
    return c.json({ data, meta });
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to list protocol entries");
  }
});

// GET /api/v1/protocol/:id
app.get("/:id", async (c) => {
  const id = c.req.param("id");
  try {
    const entry = await protocolService.getProtocolEntry(id);
    if (!entry) {
      return c.json({ error: "Not found" }, 404);
    }
    return c.json(entry);
  } catch (e: any) {
    return handleRouteError(c, e, "Failed to fetch protocol entry");
  }
});

// Method not allowed handlers (F-API-060)
app.all("/:id", (c) => {
  const allowed = ["GET"];
  if (!allowed.includes(c.req.method)) {
    c.header("Allow", allowed.join(", "));
    return c.json({ error: "Method not allowed on protocol item" }, 405);
  }
  return c.json({ error: "Not Found" }, 404);
});

app.all("/", (c) => {
  const allowed = ["GET", "POST"];
  if (!allowed.includes(c.req.method)) {
    c.header("Allow", allowed.join(", "));
    return c.json({ error: "Method not allowed on protocol collection" }, 405);
  }
  return c.json({ error: "Not Found" }, 404);
});

// --- OpenAPI registrations ---

registry.registerPath({
  method: "post",
  path: "/api/v1/protocol",
  summary: "Create protocol entry",
  description:
    "Append-only verification result. Notes required when result is failed/not-testable.",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object(protocolEntryFields),
        },
      },
    },
  },
  responses: {
    201: {
      description: "Protocol entry created",
      content: { "application/json": { schema: ProtocolEntry } },
    },
    400: {
      description: "Validation failed",
      content: { "application/json": { schema: ErrorResponse } },
    },
    404: {
      description: "Invariant not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
    409: {
      description: "Invariant is archived; results are not accepted",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/protocol",
  summary: "List protocol entries",
  description:
    "Filter by label: `labels.<key>=<value>` (any label key, repeatable for several keys; all must match).",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    query: z.object({
      invariantId: z.string().optional(),
      result: ProtocolResult.optional(),
      severity: Severity.optional().openapi({ description: "Severity of the invariant" }),
      sessionId: z.string().optional(),
      release: z.string().optional(),
      testedAfter: z
        .string()
        .optional()
        .openapi({ description: "ISO date (00:00 UTC) or date-time with Z or offset" }),
      testedBefore: z
        .string()
        .optional()
        .openapi({ description: "ISO date (00:00 UTC) or date-time with Z or offset" }),
      limit: z.number().int().min(1).max(200).optional(),
      offset: z.number().int().min(0).optional(),
    }),
  },
  responses: {
    200: {
      description: "Paginated protocol list",
      content: {
        "application/json": {
          schema: makePaginatedSchema(ProtocolListItem),
        },
      },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/protocol/{id}",
  summary: "Get protocol entry by ID",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "Protocol entry found",
      content: { "application/json": { schema: ProtocolEntry } },
    },
    404: {
      description: "Not found",
      content: { "application/json": { schema: ErrorResponse } },
    },
  },
});

export default app;

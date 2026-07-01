import { Hono } from "hono";
import { z } from "zod";
import { protocolService } from "../services/protocol.service.js";
import { protocolRepository } from "../repositories/protocol.repository.js";
import { licenseService } from "../services/license.service.js";
import { handleRouteError } from "./error-handler.js";
import {
  registry,
  ProtocolResult,
  ProtocolEntry,
  ErrorResponse,
  bearerAuth,
  cookieAuth,
} from "../openapi/registry.js";

const app = new Hono();

const createSchema = z
  .object({
    invariantId: z.string().min(1),
    result: z.enum(["passed", "failed", "not-testable"]),
    // Backward compatibility keys
    agent: z.string().optional(),
    sessionId: z.string().optional(),
    release: z.string().optional(),
    notes: z.string().optional(),
    context: z.record(z.string()).optional(),
    // New keys
    summary: z.string().optional(),
    attachments: z
      .array(
        z.object({
          url: z.string(),
          type: z.enum(["image", "video", "log", "other"]),
          name: z.string().optional(),
          sizeBytes: z.number().optional(),
        }),
      )
      .optional(),
    labels: z.record(z.string()).optional(),
  })
  .refine(
    (data) => {
      const actualSummary = data.summary ?? data.notes;
      if (data.result === "failed" || data.result === "not-testable") {
        return !!actualSummary && actualSummary.trim().length > 0;
      }
      return true;
    },
    {
      message: "summary is required when result is 'failed' or 'not-testable'",
      path: ["summary"],
    },
  );

const listQuerySchema = z.object({
  invariantId: z.string().optional(),
  result: z.enum(["passed", "failed", "not-testable"]).optional(),
  severity: z.enum(["critical", "high", "medium", "low"]).optional(),
  createdBy: z.string().optional(),
  sessionId: z.string().optional(),
  release: z.string().optional(),
  testedAfter: z.string().datetime().optional(),
  testedBefore: z.string().datetime().optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

// POST /api/v1/protocol
app.post("/", async (c) => {
  const body = await c.req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
  }

  const auth = c.get("auth");
  try {
    const testedAfter = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const count = await protocolRepository.countInWindow(testedAfter);
    const limit = licenseService.getMaxProtocolsPerWindow();
    if (count >= limit) {
      return c.json(
        {
          error: `Protocol volume limit reached. The current license limit is maxProtocolsPerWindow = ${limit} per 30-day rolling window.`,
        },
        402,
      );
    }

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

  const {
    invariantId,
    result,
    severity,
    createdBy,
    sessionId,
    release,
    testedAfter,
    testedBefore,
  } = parsed.data;
  const limit = parsed.data.limit ?? 50;
  const offset = parsed.data.offset ?? 0;

  // Add exists-based label filtering
  const labelFilters: Array<{ key: string; value: string }> = [];
  for (const [key, val] of Object.entries(raw)) {
    if (key.startsWith("labels.")) {
      labelFilters.push({ key: key.slice(7), value: val as string });
    }
  }
  if (sessionId) {
    labelFilters.push({ key: "session", value: sessionId });
  }
  if (release) {
    labelFilters.push({ key: "release", value: release });
  }

  try {
    const { data, total } = await protocolService.listProtocolEntries(
      {
        invariantId,
        result,
        severity,
        createdBy,
        testedAfter,
        testedBefore,
        labelFilters,
      },
      limit,
      offset,
    );
    const page = Math.floor(offset / limit) + 1;
    const totalPages = Math.ceil(total / limit);
    return c.json({ data, meta: { total, limit, offset, page, totalPages } });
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
          schema: z.object({
            invariantId: z.string().min(1),
            result: ProtocolResult,
            agent: z.string().optional(),
            sessionId: z.string().optional(),
            release: z.string().optional(),
            notes: z.string().optional(),
            context: z.record(z.string()).optional(),
            summary: z.string().optional(),
            attachments: z
              .array(
                z.object({
                  url: z.string(),
                  type: z.enum(["image", "video", "log", "other"]),
                  name: z.string().optional(),
                  sizeBytes: z.number().optional(),
                }),
              )
              .optional(),
            labels: z.record(z.string()).optional(),
          }),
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
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/protocol",
  summary: "List protocol entries",
  security: [{ [bearerAuth.name]: [] }, { [cookieAuth.name]: [] }],
  request: {
    query: z.object({
      invariantId: z.string().optional(),
      result: ProtocolResult.optional(),
      sessionId: z.string().optional(),
      release: z.string().optional(),
      testedAfter: z.string().optional(),
      testedBefore: z.string().optional(),
      limit: z.string().optional(),
      offset: z.string().optional(),
    }),
  },
  responses: {
    200: {
      description: "Paginated protocol list",
      content: {
        "application/json": {
          schema: z.object({
            data: z.array(ProtocolEntry),
            limit: z.number(),
            offset: z.number(),
          }),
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

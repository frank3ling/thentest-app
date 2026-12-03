import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { requestLogger } from "./middleware/request-logger.middleware.js";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import invariantRoutes from "./routes/invariants.js";
import protocolRoutes from "./routes/protocol.js";
import mcpRoutes from "./routes/mcp.js";
import authRoutes from "./routes/auth.js";
import adminRoutes from "./routes/admin.js";
import promptsRoutes from "./routes/prompts.js";
import { authMiddleware } from "./middleware/auth.middleware.js";
import { bootstrap } from "./services/bootstrap.service.js";
import { getJwtSecret } from "./services/jwt.service.js";
import { getOpenApiDocument } from "./openapi.js";
import { ping, runMigrations } from "./persistence/db.js";
import fs from "node:fs";
import path from "node:path";

export const app = new Hono();

app.use("*", requestLogger());

app.use(
  "/api/*",
  bodyLimit({
    maxSize: 1024 * 1024, // 1MB
  }),
);
app.use(
  "/mcp",
  bodyLimit({
    maxSize: 1024 * 1024, // 1MB
  }),
);

// Configure CORS policy (F-API-081; hardened F-API-100).
// The API always sends credentials (session cookie), so reflecting an arbitrary
// origin under `credentials: true` would let any website make authenticated
// requests. We therefore only reflect origins from an explicit allowlist and
// never honour "*" (which is additionally rejected at startup in start()).
// Env is read per request so deployments can configure CORS_ORIGIN at runtime.
app.use(
  "/api/*",
  cors({
    origin: (origin) => {
      const allowlist = (process.env.CORS_ORIGIN ?? "")
        .split(",")
        .map((o) => o.trim())
        .filter((o) => o && o !== "*");
      return allowlist.includes(origin) ? origin : undefined;
    },
    credentials: true,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "Cookie"],
    exposeHeaders: ["Content-Length", "Retry-After"],
  }),
);

app.onError((err, c) => {
  if (err instanceof SyntaxError) {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }
  console.error("[error]", err);
  return c.json({ error: "Internal Server Error" }, 500);
});

// Security headers (ZAP WARN-10021, WARN-90004, Clickjacking, CSP, HSTS)
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Cross-Origin-Resource-Policy", "same-origin");
  c.header("X-Frame-Options", "DENY");
  c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  // script-src without 'unsafe-inline' (F-API-104): the Vite build emits no inline
  // scripts (verified against dist/index.html), so inline-script XSS is blocked at
  // the CSP layer. style-src keeps 'unsafe-inline' — components use style="..."
  // attributes (35 occurrences), which is a far weaker vector.
  c.header(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none';",
  );
});

// Public routes
app.get("/api/v1/health", async (c) => {
  // Health reflects database reachability (INV-DB-006).
  try {
    await ping();
    return c.json({ status: "ok", timestamp: new Date().toISOString() });
  } catch (err) {
    console.error("[health] database unreachable:", err);
    return c.json({ status: "unavailable", timestamp: new Date().toISOString() }, 503);
  }
});
app.get("/api/v1/openapi.json", (c) => {
  return c.json(getOpenApiDocument());
});
app.route("/api/v1/auth", authRoutes);

// Protected routes
app.use("/api/v1/invariants", authMiddleware);
app.use("/api/v1/invariants/*", authMiddleware);
app.use("/api/v1/protocol", authMiddleware);
app.use("/api/v1/protocol/*", authMiddleware);
app.use("/api/v1/admin", authMiddleware);
app.use("/api/v1/admin/*", authMiddleware);
app.use("/api/v1/prompts", authMiddleware);
app.use("/api/v1/prompts/*", authMiddleware);

app.route("/api/v1/invariants", invariantRoutes);
app.route("/api/v1/protocol", protocolRoutes);
app.route("/api/v1/admin", adminRoutes);
app.route("/api/v1/prompts", promptsRoutes);
app.route("/mcp", mcpRoutes);

// Serve static assets from public folder if it exists
const publicDir = path.resolve("./public");
if (fs.existsSync(publicDir)) {
  console.log(`[server] Serving static files from ${publicDir}`);
  app.use("/*", serveStatic({ root: "./public" }));

  // SPA fallback: Serve index.html for any GET request with Accept: text/html (non-API)
  app.get("*", (c, next) => {
    const accept = c.req.header("Accept") || "";
    const isApiRequest = c.req.path.startsWith("/api/") || c.req.path.startsWith("/mcp");
    if (!isApiRequest && accept.includes("text/html")) {
      const htmlPath = path.join(publicDir, "index.html");
      if (fs.existsSync(htmlPath)) {
        return c.html(fs.readFileSync(htmlPath, "utf-8"));
      }
    }
    return next();
  });
}

const port = Number(process.env.API_PORT) || 3000;

async function start(): Promise<void> {
  // Fail-fast on the dangerous wildcard + credentials combination (F-API-100).
  if (process.env.CORS_ORIGIN === "*") {
    console.error(
      '[cors] CORS_ORIGIN="*" is not allowed: the API sends the session cookie, and ' +
        "reflecting an arbitrary origin would expose it to every website. Set CORS_ORIGIN " +
        "to an explicit origin or comma-separated allowlist.",
    );
    process.exit(1);
  }

  // A typo such as TRUST_PROXY=TRUE would otherwise switch proxy mode off silently, and every
  // client would share the proxy's IP in the rate limit (INV-COMPL-013).
  const trustProxy = process.env.TRUST_PROXY;
  if (trustProxy !== undefined && !["true", "false", ""].includes(trustProxy)) {
    console.error(
      `[config] TRUST_PROXY=${JSON.stringify(trustProxy)} is not allowed: use "true" behind a ` +
        'reverse proxy or "false" (default).',
    );
    process.exit(1);
  }

  // Fail-fast on a missing/too-short JWT_SECRET unless NODE_ENV is development or test
  // (F-API-105, F-API-152, INV-COMPL-011):
  // getJwtSecret() is otherwise first called on login, so the server would start and
  // report healthy while every login and invite redemption fails with a 500.
  try {
    getJwtSecret();
  } catch (err) {
    console.error(`[auth] ${(err as Error).message}`);
    process.exit(1);
  }

  // Always run migrations on startup so a bare `node dist/index.js` (no NODE_ENV)
  // never serves on an un-migrated schema (F-API-126). Migrations are idempotent.
  console.log("[db] Running database migrations...");
  try {
    await runMigrations();
    console.log("[db] Migrations completed successfully");
  } catch (err) {
    console.error("[db] Migration failed:", err);
    process.exit(1);
  }

  await bootstrap();

  const server = serve({ fetch: app.fetch, port }, (info) => {
    console.log(`Server running on http://localhost:${info.port}`);
  });

  // Graceful shutdown (F-API-123): stop accepting connections and let in-flight
  // requests drain before exiting, with a hard timeout as a backstop.
  const shutdown = (signal: string) => {
    console.log(`[server] ${signal} received — shutting down gracefully`);
    server.close(() => {
      console.log("[server] closed cleanly");
      process.exit(0);
    });
    setTimeout(() => {
      console.error("[server] forced exit after 10s shutdown timeout");
      process.exit(1);
    }, 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

if (process.env.NODE_ENV !== "test") {
  start();
}

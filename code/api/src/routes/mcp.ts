import { Hono } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "../mcp/server.js";
import { verifySystemToken } from "../services/auth.utils.js";

const app = new Hono();

// Store transports by session for stateful connections
const transports = new Map<string, WebStandardStreamableHTTPServerTransport>();

app.all("/", async (c) => {
  // Authenticate MCP requests (F-API-065)
  const authHeader = c.req.header("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return c.json({ error: "Authentication required" }, 401);
  }
  const tokenValue = authHeader.slice(7);

  let verifiedToken: { id: string; name: string };
  try {
    verifiedToken = await verifySystemToken(tokenValue);
  } catch (err: any) {
    return c.json({ error: err.message || "Invalid token" }, err.statusCode || 401);
  }

  const sessionId = c.req.header("mcp-session-id");

  // Clean up session if client aborts the request
  if (sessionId) {
    c.req.raw.signal.addEventListener("abort", () => {
      transports.delete(sessionId);
    });
  }

  // Existing session
  if (sessionId && transports.has(sessionId)) {
    const transport = transports.get(sessionId);
    if (transport) return transport.handleRequest(c.req.raw);
  }

  // New session (POST with initialize)
  if (c.req.method === "POST") {
    let transportSessionId: string | undefined;
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: (id) => {
        transportSessionId = id;
        transports.set(id, transport);
      },
    });

    transport.onclose = () => {
      const id = transport.sessionId;
      if (id) transports.delete(id);
    };

    c.req.raw.signal.addEventListener("abort", () => {
      if (transportSessionId) {
        transports.delete(transportSessionId);
      }
    });

    const server = createMcpServer(verifiedToken.id);
    await server.connect(transport);

    return transport.handleRequest(c.req.raw);
  }

  // GET/DELETE without session
  return c.json({ error: "No active session. Send an initialize request first." }, 400);
});

export default app;

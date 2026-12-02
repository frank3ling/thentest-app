import { Hono, type Context } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "../mcp/server.js";
import { verifySystemToken } from "../services/auth.utils.js";
import { handleRouteError, isKnownError } from "./error-handler.js";

const app = new Hono();

// Store transports by session for stateful connections. Each entry is bound to
// the token that created it and carries a last-access timestamp so idle sessions
// can be reaped and the map cannot grow unbounded (F-API-106).
interface Session {
  transport: WebStandardStreamableHTTPServerTransport;
  tokenId: string;
  lastAccess: number;
}
const transports = new Map<string, Session>();
const SESSION_IDLE_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 1000;

function sweepIdleSessions(now: number): void {
  for (const [id, s] of transports) {
    if (now - s.lastAccess > SESSION_IDLE_MS) transports.delete(id);
  }
}

/** The system token from the Authorization header, or the 401 response (F-API-065). */
async function authenticate(c: Context): Promise<{ id: string; name: string } | Response> {
  const authHeader = c.req.header("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return c.json({ error: "Authentication required" }, 401);
  }
  try {
    return await verifySystemToken(authHeader.slice(7));
  } catch (err) {
    // Known token errors keep their status and message; anything else stays generic (500).
    if (!isKnownError(err)) return handleRouteError(c, err, "Token check failed");
    return c.json({ error: err.message }, err.statusCode as 401);
  }
}

function resumeSession(c: Context, sessionId: string, tokenId: string, now: number) {
  const session = transports.get(sessionId);
  // Unknown or terminated session (idle sweep, DELETE, restart): 404 per the
  // Streamable HTTP transport, so the client re-initializes (INV-MCP-001, F-API-163).
  if (!session) {
    return c.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Session not found" }, id: null },
      404,
    );
  }
  // A session may only be reused by the token that created it (F-API-106).
  if (session.tokenId !== tokenId) {
    return c.json({ error: "Session does not belong to this token" }, 403);
  }
  session.lastAccess = now;
  // Clean up the session if its owner aborts the request — registered only after the owner
  // check, so a request with another token cannot end the session (F-API-106).
  c.req.raw.signal.addEventListener("abort", () => {
    transports.delete(sessionId);
  });
  return session.transport.handleRequest(c.req.raw);
}

/** New session (POST with initialize). */
async function openSession(c: Context, tokenId: string) {
  if (transports.size >= MAX_SESSIONS) {
    return c.json({ error: "Too many active MCP sessions. Try again later." }, 503);
  }
  let transportSessionId: string | undefined;
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: () => crypto.randomUUID(),
    onsessioninitialized: (id) => {
      transportSessionId = id;
      transports.set(id, { transport, tokenId, lastAccess: Date.now() });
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

  const server = createMcpServer(tokenId);
  await server.connect(transport);

  return transport.handleRequest(c.req.raw);
}

app.all("/", async (c) => {
  const verifiedToken = await authenticate(c);
  if (verifiedToken instanceof Response) return verifiedToken;

  const now = Date.now();
  sweepIdleSessions(now);

  const sessionId = c.req.header("mcp-session-id");
  if (sessionId) {
    return resumeSession(c, sessionId, verifiedToken.id, now);
  }

  if (c.req.method === "POST") {
    return openSession(c, verifiedToken.id);
  }

  // GET/DELETE without session
  return c.json({ error: "No active session. Send an initialize request first." }, 400);
});

export default app;

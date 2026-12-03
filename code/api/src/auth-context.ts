/**
 * Who is acting: set by the auth middleware or the MCP endpoint, read by the services. Lives
 * outside the HTTP layer so the services do not depend on Hono middleware.
 */
export interface AuthContext {
  userId: string;
  role?: "admin" | "user" | "mcp";
  source: "human" | "ai";
  type: "session" | "system-token" | "mcp";
  ipAddress?: string | null;
}

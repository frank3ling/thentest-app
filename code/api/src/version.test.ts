import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { getOpenApiDocument } from "./openapi.js";
import { createMcpServer } from "./mcp/server.js";

// One version per release: the API package, the frontend package (shown in the profile menu,
// licensing.md), the OpenAPI document and the MCP server info must all say the same.
const read = (path: string) =>
  (JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as { version: string }).version;
const apiVersion = read("../package.json");

describe("release version is the same everywhere", () => {
  it("frontend package.json matches the API package.json", () => {
    expect(read("../../frontend/package.json")).toBe(apiVersion);
  });

  it("OpenAPI info.version matches", () => {
    expect(getOpenApiDocument().info.version).toBe(apiVersion);
  });

  it("MCP server info matches", () => {
    const server = createMcpServer() as unknown as { server: { _serverInfo: { version: string } } };
    expect(server.server._serverInfo.version).toBe(apiVersion);
  });
});

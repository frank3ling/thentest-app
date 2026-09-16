import { OpenApiGeneratorV3 } from "@asteasolutions/zod-to-openapi";
import { registry } from "./openapi/registry.js";

// Import routes to trigger OpenAPI path registration side effects
import "./routes/invariants.js";
import "./routes/protocol.js";
import "./routes/auth.js";
import "./routes/admin.js";
import "./routes/prompts.js";
import "./routes/license.js";

export function getOpenApiDocument() {
  const generator = new OpenApiGeneratorV3(registry.definitions);
  return generator.generateDocument({
    openapi: "3.0.3",
    info: {
      title: "Invariants System API",
      version: "0.1.0",
      description:
        "REST API for managing quality invariants and their verification protocol. " +
        "Invariants are structured quality assertions; protocol entries are append-only verification results.",
    },
    servers: [{ url: "http://localhost:3000", description: "Local development" }],
  });
}

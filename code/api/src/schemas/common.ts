import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { httpUrl } from "./url.js";

// The domain types shared by REST validation, the MCP tools and the OpenAPI document. The
// .openapi() names keep them as named components in openapi.json.
extendZodWithOpenApi(z);

export const Severity = z.enum(["critical", "high", "medium", "low"]).openapi("Severity");

export const InvariantStatus = z
  .enum(["pending", "active", "inactive", "archived"])
  .openapi("InvariantStatus");

export const Source = z.enum(["human", "ai"]).openapi("Source");

export const ProtocolResult = z
  .enum(["passed", "failed", "not-testable"])
  .openapi("ProtocolResult");

// Attachment of a protocol entry — shared by the response schema below, the request
// schema (schemas/protocol.ts) and the MCP tool (PR-124).
export const Attachment = z.object({
  url: httpUrl(), // INV-PROT-007 (PR-133)
  type: z.enum(["image", "video", "log", "other"]),
  name: z.string().optional(),
  sizeBytes: z.number().optional(),
});

/**
 * Description of the protocol `summary` field, shared by the OpenAPI request and response schema
 * and the MCP tool (PR-126: exploratory passed; PR-128: no credentials or personal data).
 */
const SUMMARY_RULES =
  "For failed/not-testable results, this MUST describe expectation, reality, execution path, and diagnostic logs (refer to 'reporting_instructions' prompt for the exact template). " +
  "A passed result from an exploratory session MUST name the paths that were covered. " +
  "Never include credentials of any account (passwords, tokens, cookies, session IDs, API keys) or personal data of real users or customers: entries cannot be deleted. Replace such values with [REDACTED] and keep the field name. " +
  "These rules are not enforced by the server.";
export const SUMMARY_DESCRIPTION = `Markdown summary of verification. ${SUMMARY_RULES}`;
export const NOTES_DESCRIPTION = `Observation (legacy, maps to summary). ${SUMMARY_RULES}`;

import { describe, it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "./server.js";

// PR-124 (proposals 3 and 5): the schemas move to shared modules, but what agents see in
// tools/list — names, descriptions, input schemas — must not change. The snapshot was
// recorded before the refactoring.
describe("MCP tools/list output (PR-124)", () => {
  it("is unchanged", async () => {
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await createMcpServer().connect(st);
    const client = new Client({ name: "schema-snapshot", version: "1.0.0" }, { capabilities: {} });
    await client.connect(ct);
    const { tools } = await client.listTools();
    expect(tools).toMatchInlineSnapshot(`
      [
        {
          "_meta": undefined,
          "annotations": undefined,
          "description": "Create a new invariant. Returns the created invariant with generated ID and status 'pending'.",
          "execution": {
            "taskSupport": "forbidden",
          },
          "inputSchema": {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "properties": {
              "assertion": {
                "description": "What exactly counts as fulfilled — machine-readable",
                "minLength": 1,
                "type": "string",
              },
              "failureIndicator": {
                "description": "Symptoms when the invariant is violated",
                "minLength": 1,
                "type": "string",
              },
              "labels": {
                "additionalProperties": {
                  "type": "string",
                },
                "description": "Key-value labels for categorization",
                "propertyNames": {
                  "type": "string",
                },
                "type": "object",
              },
              "precondition": {
                "description": "System state required for verification",
                "type": "string",
              },
              "referenceUrl": {
                "description": "http(s) URL to the source requirement (Jira, Git, Confluence)",
                "format": "uri",
                "type": "string",
              },
              "severity": {
                "enum": [
                  "critical",
                  "high",
                  "medium",
                  "low",
                ],
                "type": "string",
              },
              "statement": {
                "description": "The invariant statement — one sentence, timeless",
                "minLength": 1,
                "type": "string",
              },
              "title": {
                "description": "Short title for the invariant",
                "minLength": 1,
                "type": "string",
              },
              "verificationHint": {
                "description": "Possible path to verify",
                "type": "string",
              },
            },
            "required": [
              "title",
              "statement",
              "severity",
              "assertion",
              "failureIndicator",
              "referenceUrl",
            ],
            "type": "object",
          },
          "name": "create_invariant",
          "title": undefined,
        },
        {
          "_meta": undefined,
          "annotations": undefined,
          "description": "List invariants with optional filters. Returns paginated results.",
          "execution": {
            "taskSupport": "forbidden",
          },
          "inputSchema": {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "properties": {
              "labels": {
                "additionalProperties": {
                  "type": "string",
                },
                "description": "Filter by labels (all must match)",
                "propertyNames": {
                  "type": "string",
                },
                "type": "object",
              },
              "lastResult": {
                "enum": [
                  "passed",
                  "failed",
                  "not-testable",
                ],
                "type": "string",
              },
              "limit": {
                "description": "Max results (default 50, max 200)",
                "maximum": 200,
                "minimum": 1,
                "type": "integer",
              },
              "offset": {
                "description": "Pagination offset",
                "maximum": 9007199254740991,
                "minimum": 0,
                "type": "integer",
              },
              "q": {
                "description": "Fulltext search over title and statement",
                "type": "string",
              },
              "severity": {
                "enum": [
                  "critical",
                  "high",
                  "medium",
                  "low",
                ],
                "type": "string",
              },
              "status": {
                "description": "Filter by status",
                "enum": [
                  "pending",
                  "active",
                  "inactive",
                  "archived",
                ],
                "type": "string",
              },
            },
            "type": "object",
          },
          "name": "list_invariants",
          "title": undefined,
        },
        {
          "_meta": undefined,
          "annotations": undefined,
          "description": "Get a single invariant by ID.",
          "execution": {
            "taskSupport": "forbidden",
          },
          "inputSchema": {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "properties": {
              "id": {
                "description": "Invariant ID (UUID, as returned by list_invariants)",
                "type": "string",
              },
            },
            "required": [
              "id",
            ],
            "type": "object",
          },
          "name": "get_invariant",
          "title": undefined,
        },
        {
          "_meta": undefined,
          "annotations": undefined,
          "description": "Update fields of an invariant (partial update). Cannot update archived invariants.",
          "execution": {
            "taskSupport": "forbidden",
          },
          "inputSchema": {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "properties": {
              "assertion": {
                "minLength": 1,
                "type": "string",
              },
              "failureIndicator": {
                "minLength": 1,
                "type": "string",
              },
              "id": {
                "description": "Invariant ID",
                "type": "string",
              },
              "labels": {
                "additionalProperties": {
                  "type": "string",
                },
                "description": "Key-value labels (replaces all existing labels)",
                "propertyNames": {
                  "type": "string",
                },
                "type": "object",
              },
              "precondition": {
                "type": "string",
              },
              "referenceUrl": {
                "description": "http(s) URL to the source requirement (Jira, Git, Confluence)",
                "format": "uri",
                "type": "string",
              },
              "severity": {
                "enum": [
                  "critical",
                  "high",
                  "medium",
                  "low",
                ],
                "type": "string",
              },
              "statement": {
                "minLength": 1,
                "type": "string",
              },
              "status": {
                "description": "Not settable via MCP — status transitions require a human session",
              },
              "title": {
                "minLength": 1,
                "type": "string",
              },
              "verificationHint": {
                "type": "string",
              },
            },
            "required": [
              "id",
            ],
            "type": "object",
          },
          "name": "update_invariant",
          "title": undefined,
        },
        {
          "_meta": undefined,
          "annotations": undefined,
          "description": "Log a verification result for an invariant. Notes/summary are required for 'failed' and 'not-testable'.",
          "execution": {
            "taskSupport": "forbidden",
          },
          "inputSchema": {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "properties": {
              "agent": {
                "description": "Name/ID of the verifying agent",
                "type": "string",
              },
              "attachments": {
                "items": {
                  "properties": {
                    "name": {
                      "type": "string",
                    },
                    "sizeBytes": {
                      "type": "number",
                    },
                    "type": {
                      "enum": [
                        "image",
                        "video",
                        "log",
                        "other",
                      ],
                      "type": "string",
                    },
                    "url": {
                      "format": "uri",
                      "type": "string",
                    },
                  },
                  "required": [
                    "url",
                    "type",
                  ],
                  "type": "object",
                },
                "type": "array",
              },
              "context": {
                "additionalProperties": {
                  "type": "string",
                },
                "description": "Key-value context (URL, browser, etc.)",
                "propertyNames": {
                  "type": "string",
                },
                "type": "object",
              },
              "invariantId": {
                "description": "ID of the invariant being verified",
                "minLength": 1,
                "type": "string",
              },
              "labels": {
                "additionalProperties": {
                  "type": "string",
                },
                "description": "Custom labels",
                "propertyNames": {
                  "type": "string",
                },
                "type": "object",
              },
              "notes": {
                "description": "Observation (legacy, maps to summary). For failed/not-testable results, this MUST describe expectation, reality, execution path, and diagnostic logs (refer to 'reporting_instructions' prompt for the exact template). A passed result from an exploratory session MUST name the paths that were covered. Never include credentials of any account (passwords, tokens, cookies, session IDs, API keys) or personal data of real users or customers: entries cannot be deleted. Replace such values with [REDACTED] and keep the field name. These rules are not enforced by the server.",
                "type": "string",
              },
              "release": {
                "description": "Release/version being tested",
                "type": "string",
              },
              "result": {
                "enum": [
                  "passed",
                  "failed",
                  "not-testable",
                ],
                "type": "string",
              },
              "sessionId": {
                "description": "Session ID for grouping",
                "type": "string",
              },
              "summary": {
                "description": "Markdown summary of verification. For failed/not-testable results, this MUST describe expectation, reality, execution path, and diagnostic logs (refer to 'reporting_instructions' prompt for the exact template). A passed result from an exploratory session MUST name the paths that were covered. Never include credentials of any account (passwords, tokens, cookies, session IDs, API keys) or personal data of real users or customers: entries cannot be deleted. Replace such values with [REDACTED] and keep the field name. These rules are not enforced by the server.",
                "type": "string",
              },
            },
            "required": [
              "invariantId",
              "result",
            ],
            "type": "object",
          },
          "name": "create_protocol_entry",
          "title": undefined,
        },
        {
          "_meta": undefined,
          "annotations": undefined,
          "description": "Get a single protocol entry by ID.",
          "execution": {
            "taskSupport": "forbidden",
          },
          "inputSchema": {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "properties": {
              "id": {
                "description": "Protocol entry ID",
                "type": "string",
              },
            },
            "required": [
              "id",
            ],
            "type": "object",
          },
          "name": "get_protocol_entry",
          "title": undefined,
        },
        {
          "_meta": undefined,
          "annotations": undefined,
          "description": "List protocol entries with optional filters.",
          "execution": {
            "taskSupport": "forbidden",
          },
          "inputSchema": {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "properties": {
              "invariantId": {
                "description": "Filter by invariant ID",
                "type": "string",
              },
              "limit": {
                "maximum": 200,
                "minimum": 1,
                "type": "integer",
              },
              "offset": {
                "maximum": 9007199254740991,
                "minimum": 0,
                "type": "integer",
              },
              "result": {
                "enum": [
                  "passed",
                  "failed",
                  "not-testable",
                ],
                "type": "string",
              },
              "sessionId": {
                "type": "string",
              },
            },
            "type": "object",
          },
          "name": "list_protocol_entries",
          "title": undefined,
        },
      ]
    `);
  });

  // PR-128: the summary/notes descriptions name the data rule and the exploratory passed.
  it("describes summary and notes of create_protocol_entry with the data rule (PR-128)", async () => {
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await createMcpServer().connect(st);
    const client = new Client({ name: "pr-128", version: "1.0.0" }, { capabilities: {} });
    await client.connect(ct);
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "create_protocol_entry");
    const props = tool?.inputSchema.properties as Record<string, { description?: string }>;
    for (const field of ["summary", "notes"]) {
      expect(props[field].description).toMatch(/credentials/i);
      expect(props[field].description).toMatch(/personal data/i);
      expect(props[field].description).toMatch(/exploratory[^.]*MUST[^.]*paths/i);
      expect(props[field].description).toMatch(/session IDs/i);
      expect(props[field].description).toMatch(/not enforced by the server/i);
    }
  });
});

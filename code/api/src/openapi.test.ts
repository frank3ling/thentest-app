import { expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { getOpenApiDocument } from "./openapi.js";

test("OpenAPI spec is in sync with committed openapi.json", () => {
  const committedPath = path.resolve(import.meta.dirname, "../../../openapi.json");

  if (!fs.existsSync(committedPath)) {
    throw new Error(`Committed openapi.json not found at ${committedPath}`);
  }

  const committedJson = JSON.parse(fs.readFileSync(committedPath, "utf-8"));
  const generatedJson = JSON.parse(JSON.stringify(getOpenApiDocument()));

  expect(generatedJson).toEqual(committedJson);
});

// PR-128: a client that only reads the schema learns the data rule and the exploratory passed.
test("summary/notes descriptions (request and response) name the data rule and exploratory passed", () => {
  const doc = JSON.parse(JSON.stringify(getOpenApiDocument()));
  const request =
    doc.paths["/api/v1/protocol"].post.requestBody.content["application/json"].schema.properties;
  const descriptions: string[] = [
    request.summary.description ?? "",
    request.notes.description ?? "",
    doc.components.schemas.ProtocolEntry.properties.summary.description ?? "",
  ];
  for (const description of descriptions) {
    expect(description).toMatch(/exploratory[^.]*MUST[^.]*paths/i);
    for (const term of [/passwords/i, /tokens/i, /cookies/i, /session IDs/i, /API keys/i]) {
      expect(description).toMatch(term);
    }
    expect(description).toMatch(/personal data of real users or customers/i);
    expect(description).toMatch(/keep the field name/i);
    expect(description).toMatch(/not enforced by the server/i);
  }
});

// F-API-197: the status endpoint documents every error the route and service return.
test("PATCH /invariants/{id}/status documents 400, 403, 404 and 409 (INV-MGMT-010)", () => {
  const doc = JSON.parse(JSON.stringify(getOpenApiDocument()));
  const op = doc.paths["/api/v1/invariants/{id}/status"].patch;
  expect(Object.keys(op.responses).sort()).toEqual(["200", "400", "403", "404", "409"]);
  const body = op.requestBody.content["application/json"].schema;
  expect(body.additionalProperties).toBe(false);
  expect(Object.keys(body.properties)).toEqual(["status"]);
});

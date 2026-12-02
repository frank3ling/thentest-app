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
test("request body summary of POST /api/v1/protocol names the data rule and exploratory passed", () => {
  const doc = JSON.parse(JSON.stringify(getOpenApiDocument()));
  const props =
    doc.paths["/api/v1/protocol"].post.requestBody.content["application/json"].schema.properties;
  for (const field of ["summary", "notes"]) {
    const description: string = props[field].description ?? "";
    expect(description).toMatch(/credentials/i);
    expect(description).toMatch(/personal data/i);
    expect(description).toMatch(/exploratory/i);
  }
  const response: string = doc.components.schemas.ProtocolEntry.properties.summary.description;
  expect(response).toMatch(/credentials/i);
  expect(response).toMatch(/exploratory/i);
});

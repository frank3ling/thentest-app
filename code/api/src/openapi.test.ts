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

import fs from "node:fs";
import path from "node:path";
import { getOpenApiDocument } from "../src/openapi.js";

const doc = getOpenApiDocument();
const outputPath = path.resolve(import.meta.dirname, "../../../openapi.json");
fs.writeFileSync(outputPath, JSON.stringify(doc, null, 2), "utf-8");
console.log(`OpenAPI specification generated successfully at: ${outputPath}`);

import fs from "node:fs";

// Shared static-analysis helpers for Bauplan-Tests (Fitness Functions, teststrategie.md).
// Deliberately source-text based rather than runtime schema introspection: the Zod
// schemas these tests check are intentionally not exported (no export solely for
// testability), so a Bauplan-Test reads the same source a human reviewer would.

export function extractBlock(filePath: string, startMarker: RegExp): string {
  const content = fs.readFileSync(filePath, "utf-8");
  const startIdx = content.search(startMarker);
  if (startIdx === -1) {
    throw new Error(`Marker ${startMarker} not found in ${filePath}`);
  }
  const openBrace = content.indexOf("{", startIdx);
  let depth = 0;
  let i = openBrace;
  for (; i < content.length; i++) {
    if (content[i] === "{") depth++;
    if (content[i] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  return content.slice(openBrace, i + 1);
}

export function topLevelKeys(schemaBlock: string): string[] {
  // Top-level "key:" lines inside a z.object({...}) block (depth-aware so nested
  // objects like labels: z.record(...) don't leak their own unrelated keys).
  const keys: string[] = [];
  let depth = 0;
  for (const rawLine of schemaBlock.split("\n")) {
    const line = rawLine.trim();
    const opens = (line.match(/{/g) || []).length;
    const closes = (line.match(/}/g) || []).length;
    if (depth === 1) {
      // "?" handles optional TS interface properties (title?: string), which
      // zod object shorthand (title: z.string().optional()) never uses.
      const m = line.match(/^([a-zA-Z0-9_]+)\??:/);
      if (m) keys.push(m[1]);
    }
    depth += opens - closes;
  }
  return keys;
}

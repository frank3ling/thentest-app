import fs from "node:fs";
import path from "node:path";
import { userRepository } from "./repositories/user.repository.js";
import { db, type TxClient } from "./persistence/db.js";

/**
 * Reads a prompt template from the repo's `prompts/` folder. Shared by the MCP server
 * and GET /api/v1/prompts/:name so both resolve the same file the same way.
 * Container: `prompts/` sits next to the working directory; dev: two levels up from code/api.
 */
export function loadPromptFile(filename: string): string {
  const candidates = [
    path.resolve(process.cwd(), "prompts", filename),
    path.resolve(process.cwd(), "..", "..", "prompts", filename),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    throw new Error(`Prompt file ${filename} not found at any resolved path`);
  }
  return fs.readFileSync(filePath, "utf-8");
}

/**
 * Resolves the display name or email for the creator of an invariant or protocol entry.
 */
export async function resolveCreatedBy(createdBy: string): Promise<string> {
  if (createdBy === "mcp-agent" || createdBy === "[deleted]") {
    return createdBy;
  }
  if (createdBy.startsWith("token:")) {
    const tokenId = createdBy.slice(6);
    const token = await userRepository.findSystemTokenById(tokenId);
    return token ? `Agent with ${token.name}` : createdBy;
  }
  const user = await userRepository.findById(createdBy);
  return user?.email ?? createdBy;
}

/**
 * Resolves the display names or emails for a list of creator IDs in batch to avoid N+1 query patterns.
 */
export async function resolveCreatedByBatch(
  createdByIds: string[],
  tx: TxClient = db,
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(createdByIds.filter(Boolean)));
  const resultMap = new Map<string, string>();
  if (uniqueIds.length === 0) return resultMap;

  const { userIds, tokenIds } = splitCreatorIds(uniqueIds);

  // Batch lookups go through the repository so this stays out of the persistence
  // layer (F-API-119).
  const [usersList, tokensList] = await Promise.all([
    userRepository.findEmailsByIds(userIds, tx),
    userRepository.findSystemTokenNamesByIds(tokenIds, tx),
  ]);

  for (const user of usersList) {
    resultMap.set(user.id, user.email);
  }
  for (const token of tokensList) {
    resultMap.set(`token:${token.id}`, `Agent with ${token.name}`);
  }

  // Fallback for missing/unresolved entities, and "mcp-agent"/"[deleted]", which stand for themselves
  for (const id of uniqueIds) {
    if (!resultMap.has(id)) {
      resultMap.set(id, id);
    }
  }

  return resultMap;
}

/** Splits creator ids into user ids and token ids; "mcp-agent" and "[deleted]" are neither. */
function splitCreatorIds(ids: string[]): { userIds: string[]; tokenIds: string[] } {
  const userIds: string[] = [];
  const tokenIds: string[] = [];
  for (const id of ids) {
    if (id === "mcp-agent" || id === "[deleted]") continue;
    if (id.startsWith("token:")) tokenIds.push(id.slice(6));
    else userIds.push(id);
  }
  return { userIds, tokenIds };
}

/**
 * Builds standard pagination metadata.
 */
export function buildPaginationMeta(total: number, limit: number, offset: number) {
  const page = Math.floor(offset / limit) + 1;
  const totalPages = Math.ceil(total / limit);
  return {
    total,
    limit,
    offset,
    page,
    totalPages,
  };
}

/**
 * Escapes the LIKE wildcards (% and _) and the escape character itself in raw
 * search queries. The backslash MUST be escaped first, otherwise a literal `\`
 * in the query would consume the following character. Callers must pair the
 * resulting pattern with `ESCAPE '\'` (F-API-107) — SQLite has no default LIKE
 * escape character.
 */
export function escapeLikeQuery(q: string): string {
  return q.replace(/[\\%_]/g, (ch) => "\\" + ch);
}

/** Label rows → `{ key: value }`; a later row with the same key wins (PR-124). */
export function toLabelRecord(rows: ReadonlyArray<{ key: string; value: string }>) {
  const record: Record<string, string> = {};
  for (const { key, value } of rows) record[key] = value;
  return record;
}

/** Label rows of many owners → one record per owner id, keyed by `idKey` (PR-124). */
export function groupLabels<K extends string>(
  rows: ReadonlyArray<{ key: string; value: string } & Record<K, string>>,
  idKey: K,
): Map<string, Record<string, string>> {
  const map = new Map<string, Record<string, string>>();
  for (const row of rows) {
    let record = map.get(row[idKey]);
    if (!record) {
      record = {};
      map.set(row[idKey], record);
    }
    record[row.key] = row.value;
  }
  return map;
}

import { userRepository } from "./repositories/user.repository.js";
import { db, type TxClient } from "./persistence/db.js";
import { users, systemTokens } from "./persistence/tables.js";
import { inArray } from "drizzle-orm";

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

  const userIds: string[] = [];
  const tokenIds: string[] = [];

  for (const id of uniqueIds) {
    if (id === "mcp-agent" || id === "[deleted]") {
      resultMap.set(id, id);
    } else if (id.startsWith("token:")) {
      tokenIds.push(id.slice(6));
    } else {
      userIds.push(id);
    }
  }

  // Batch query users
  const userPromises =
    userIds.length > 0
      ? (tx as typeof db)
          .select({ id: users.id, email: users.email })
          .from(users)
          .where(inArray(users.id, userIds))
      : Promise.resolve([]);

  // Batch query system tokens
  const tokenPromises =
    tokenIds.length > 0
      ? (tx as typeof db)
          .select({ id: systemTokens.id, name: systemTokens.name })
          .from(systemTokens)
          .where(inArray(systemTokens.id, tokenIds))
      : Promise.resolve([]);

  const [usersList, tokensList] = await Promise.all([userPromises, tokenPromises]);

  for (const user of usersList) {
    resultMap.set(user.id, user.email);
  }
  for (const token of tokensList) {
    resultMap.set(`token:${token.id}`, `Agent with ${token.name}`);
  }

  // Fallback for missing/unresolved entities
  for (const id of uniqueIds) {
    if (!resultMap.has(id)) {
      resultMap.set(id, id);
    }
  }

  return resultMap;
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
 * resulting pattern with `ESCAPE '\'` so SQLite and Postgres behave identically
 * (F-API-107) — SQLite has no default LIKE escape character.
 */
export function escapeLikeQuery(q: string): string {
  return q.replace(/[\\%_]/g, (ch) => "\\" + ch);
}

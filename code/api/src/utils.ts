import { userRepository } from "./repositories/user.repository.js";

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
 * Escapes special characters like % and _ in raw search queries to prevent wildcards in SQL LIKE statements.
 */
export function escapeLikeQuery(q: string): string {
  return q.replace(/%/g, "\\%").replace(/_/g, "\\_");
}

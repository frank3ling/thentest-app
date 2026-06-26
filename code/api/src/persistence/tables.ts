import * as sqliteSchema from "./schema.js";
import * as pgSchema from "./schema.pg.js";

/**
 * Active table set, selected by backend (see spec/persistence.md).
 *
 * The PostgreSQL tables (schema.pg.ts) are structurally identical to the SQLite
 * ones (schema.ts) — same names, same columns. We expose the active set under
 * the SQLite types so the rest of the codebase stays dialect-agnostic; runtime
 * correctness comes from the actual table objects matching the active driver.
 */
const active = (process.env.DATABASE_URL ? pgSchema : sqliteSchema) as typeof sqliteSchema;

export const {
  invariants,
  invariantLabels,
  protocolEntries,
  protocolLabels,
  systemLogs,
  users,
  invites,
  systemTokens,
  passwordResets,
} = active;

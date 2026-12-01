/**
 * Table objects for the rest of the codebase (see spec/persistence.md).
 *
 * A thin re-export of schema.ts: call sites import tables from here, so the
 * schema module stays an implementation detail of the persistence boundary
 * (INV-DB-004).
 */
export {
  invariants,
  invariantLabels,
  protocolEntries,
  protocolLabels,
  users,
  invites,
  systemTokens,
  passwordResets,
} from "./schema.js";

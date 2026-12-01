import { sql } from "drizzle-orm";
import { db } from "../db.js";

/**
 * Derives lastTestedAt / lastResult / lastSuccessAt of every invariant from its seeded
 * protocol entries, so seed data keeps the rule the API enforces: lastResult equals the
 * result of the most recent protocol entry. Invariants without entries are left as they are.
 */
export async function syncLastResult(): Promise<void> {
  await db.run(sql`
    UPDATE invariants SET
      last_tested_at = (SELECT MAX(tested_at) FROM protocol_entries pe WHERE pe.invariant_id = invariants.id),
      last_result = (SELECT result FROM protocol_entries pe WHERE pe.invariant_id = invariants.id
                     ORDER BY tested_at DESC LIMIT 1),
      last_success_at = (SELECT MAX(tested_at) FROM protocol_entries pe
                         WHERE pe.invariant_id = invariants.id AND pe.result = 'passed')
    WHERE EXISTS (SELECT 1 FROM protocol_entries pe WHERE pe.invariant_id = invariants.id)
  `);
}

import { randomUUID } from "crypto";

/**
 * Generates a new invariant ID (UUID).
 */
export function generateInvariantId(): string {
  return randomUUID();
}

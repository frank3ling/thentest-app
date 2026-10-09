import { randomBytes, randomUUID, createHash } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "../persistence/db.js";
import { users, invites } from "../persistence/tables.js";
import { invariantRepository } from "../repositories/invariant.repository.js";
import { protocolRepository } from "../repositories/protocol.repository.js";
import { userRepository } from "../repositories/user.repository.js";

/**
 * One-shot startup logic: creates the initial admin invite on first boot
 * or handles ADMIN_RESET to regenerate an invite for an existing admin.
 */
export async function bootstrap(): Promise<void> {
  let adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail) {
    adminEmail = "setup@thentest.local";
    console.warn(`[auth] ADMIN_EMAIL environment variable not set. Using fallback: ${adminEmail}`);
  }

  // ADMIN_RESET: one-shot reset — generates new invite, then refuses to repeat
  if (process.env.ADMIN_RESET === "true") {
    // Guard: check if a pending system invite already exists for this email (prevents repeated resets)
    const pendingInvite = (
      await db.select().from(invites).where(eq(invites.email, adminEmail))
    ).find((i) => !i.usedAt && new Date(i.expiresAt) > new Date());

    if (pendingInvite) {
      console.log(
        "[auth] ADMIN_RESET: pending invite already exists — skipping (remove ADMIN_RESET from env)",
      );
      return;
    }

    const existing = (await db.select().from(users).where(eq(users.email, adminEmail)).limit(1))[0];
    if (existing) {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

      // Delete user, cleanly anonymize/cleanup its references and insert new invite in one transaction
      await db.transaction(async (tx) => {
        await invariantRepository.anonymizeCreatedBy(existing.id, tx);
        await invariantRepository.anonymizeUpdatedBy(existing.id, tx);
        await protocolRepository.anonymizeCreatedBy(existing.id, tx);
        await userRepository.anonymizeSystemTokensCreatedBy(existing.id, tx);
        await userRepository.anonymizeInvitesCreatedBy(existing.id, tx);
        await userRepository.deleteUser(existing.id, tx);

        await tx.insert(invites).values({
          id: randomUUID(),
          email: adminEmail,
          tokenHash,
          createdBy: "system",
          expiresAt,
          createdAt: now,
        });
      });

      console.log("");
      console.log("╔══════════════════════════════════════════════════════════════╗");
      console.log("║  ADMIN RESET — NEW INVITE                                   ║");
      console.log("╠══════════════════════════════════════════════════════════════╣");
      console.log(`║  Email: ${adminEmail}`);
      console.log(`║  Token: ${token}`);
      console.log(`║  Open in browser: /invite/${token}`);
      console.log(`║  Redeem: POST /api/v1/auth/invite/${token}`);
      console.log(`║  Expires: ${expiresAt}`);
      console.log("╠══════════════════════════════════════════════════════════════╣");
      console.warn("║  ⚠️  CRITICAL: Remove ADMIN_RESET=true from environment NOW!  ║");
      console.log("╚══════════════════════════════════════════════════════════════╝");
      console.log("");
      return;
    }
  }

  const userCount = (await db.select().from(users)).length;
  if (userCount > 0) {
    return; // Already bootstrapped
  }

  // Generate invite for admin
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

  await db.insert(invites).values({
    id: randomUUID(),
    email: adminEmail,
    tokenHash,
    createdBy: "system",
    expiresAt,
    createdAt: now,
  });

  console.log("");
  console.log("╔══════════════════════════════════════════════════════════════╗");
  console.log("║  INITIAL ADMIN INVITE                                       ║");
  console.log("╠══════════════════════════════════════════════════════════════╣");
  console.log(`║  Email: ${adminEmail}`);
  console.log(`║  Token: ${token}`);
  console.log(`║  Open in browser: /invite/${token}`);
  console.log(`║  Redeem: POST /api/v1/auth/invite/${token}`);
  console.log(`║  Expires: ${expiresAt}`);
  console.log("╚══════════════════════════════════════════════════════════════╝");
  console.log("");
}

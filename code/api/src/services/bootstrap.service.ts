import { randomUUID } from "crypto";
import { db } from "../persistence/db.js";
import { userRepository } from "../repositories/user.repository.js";
import { purgeUser } from "./user.service.js";
import { generateToken } from "./auth.utils.js";

const INVITE_TTL_MS = 48 * 60 * 60 * 1000;

/**
 * The startup banner with the one-time invite token. Console output stays in this file:
 * it is the documented exception of INV-TEST-007 (`no-console-log.test.ts`).
 */
function printInviteBox(
  title: string,
  email: string,
  token: string,
  expiresAt: string,
  resetWarning: boolean,
): void {
  console.log("");
  console.log("╔══════════════════════════════════════════════════════════════╗");
  console.log(title);
  console.log("╠══════════════════════════════════════════════════════════════╣");
  console.log(`║  Email: ${email}`);
  console.log(`║  Token: ${token}`);
  console.log(`║  Open in browser: /invite/${token}`);
  console.log(`║  Redeem: POST /api/v1/auth/invite/${token}`);
  console.log(`║  Expires: ${expiresAt}`);
  if (resetWarning) {
    console.log("╠══════════════════════════════════════════════════════════════╣");
    console.warn("║  ⚠️  CRITICAL: Remove ADMIN_RESET=true from environment NOW!  ║");
  }
  console.log("╚══════════════════════════════════════════════════════════════╝");
  console.log("");
}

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
    const pendingInvite = (await userRepository.findInvitesByEmail(adminEmail)).find(
      (i) => !i.usedAt && new Date(i.expiresAt) > new Date(),
    );

    if (pendingInvite) {
      console.log(
        "[auth] ADMIN_RESET: pending invite already exists — skipping (remove ADMIN_RESET from env)",
      );
      return;
    }

    const existing = await userRepository.findByEmail(adminEmail);
    if (existing) {
      const { token, tokenHash } = generateToken();
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();

      // Delete user, cleanly anonymize/cleanup its references and insert new invite in one transaction
      await db.transaction(async (tx) => {
        await purgeUser(existing.id, existing.email, tx);
        await userRepository.createInvite(
          {
            id: randomUUID(),
            email: adminEmail,
            tokenHash,
            createdBy: "system",
            expiresAt,
            createdAt: now,
          },
          tx,
        );
      });

      printInviteBox(
        "║  ADMIN RESET — NEW INVITE                                   ║",
        adminEmail,
        token,
        expiresAt,
        true,
      );
      return;
    }
  }

  if ((await userRepository.countUsers()) > 0) {
    return; // Already bootstrapped
  }

  // Generate invite for admin
  const { token, tokenHash } = generateToken();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();

  await userRepository.createInvite({
    id: randomUUID(),
    email: adminEmail,
    tokenHash,
    createdBy: "system",
    expiresAt,
    createdAt: now,
  });

  printInviteBox(
    "║  INITIAL ADMIN INVITE                                       ║",
    adminEmail,
    token,
    expiresAt,
    false,
  );
}

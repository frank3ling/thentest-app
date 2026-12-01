import { describe, it, expect, afterEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { randomBytes, randomUUID } from "crypto";
import { db } from "../persistence/db.js";
import { users, invites } from "../persistence/tables.js";
import { bootstrap } from "./bootstrap.service.js";

/**
 * INV-AUTH-006, F-API-167 — ADMIN_RESET deletes the existing admin. Like a regular
 * user deletion it must leave no PII behind: old invites addressed to that email
 * are anonymized; only the fresh reset invite carries the email.
 */
describe("bootstrap ADMIN_RESET (INV-AUTH-006)", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it("anonymizes old invites for the reset admin's email", async () => {
    const email = `reset-${randomBytes(4).toString("hex")}@test.local`;
    const userId = randomBytes(16).toString("hex");
    const now = new Date().toISOString();
    await db.insert(users).values({
      id: userId,
      email,
      passwordHash: "x",
      role: "admin",
      status: "active",
      failedLoginAttempts: 0,
      isInitialAdmin: false,
      createdAt: now,
    });
    const oldInviteId = randomUUID();
    await db.insert(invites).values({
      id: oldInviteId,
      email,
      tokenHash: randomBytes(32).toString("hex"),
      createdBy: "system",
      expiresAt: now,
      createdAt: now,
      usedAt: now,
    });

    process.env.ADMIN_EMAIL = email;
    process.env.ADMIN_RESET = "true";
    const out: string[] = [];
    const log = vi.spyOn(console, "log").mockImplementation((m = "") => void out.push(String(m)));
    const warn = vi.spyOn(console, "warn").mockImplementation((m = "") => void out.push(String(m)));
    try {
      await bootstrap();
    } finally {
      log.mockRestore();
      warn.mockRestore();
    }

    const old = (await db.select().from(invites).where(eq(invites.id, oldInviteId)))[0];
    expect(old.email).toBe("[deleted]");
    expect(await db.select().from(users).where(eq(users.id, userId))).toHaveLength(0);
    const current = await db.select().from(invites).where(eq(invites.email, email));
    expect(current).toHaveLength(1);
    expect(current[0].usedAt).toBeNull();

    // The invite banner is unchanged by the PR-124 refactoring (printInviteBox).
    const token = out.find((l) => l.startsWith("║  Token: "))?.slice("║  Token: ".length) ?? "";
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(out).toEqual([
      "",
      "╔══════════════════════════════════════════════════════════════╗",
      "║  ADMIN RESET — NEW INVITE                                   ║",
      "╠══════════════════════════════════════════════════════════════╣",
      `║  Email: ${email}`,
      `║  Token: ${token}`,
      `║  Open in browser: /invite/${token}`,
      `║  Redeem: POST /api/v1/auth/invite/${token}`,
      `║  Expires: ${current[0].expiresAt}`,
      "╠══════════════════════════════════════════════════════════════╣",
      "║  ⚠️  CRITICAL: Remove ADMIN_RESET=true from environment NOW!  ║",
      "╚══════════════════════════════════════════════════════════════╝",
      "",
    ]);
  });
});

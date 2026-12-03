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

/**
 * auth.md § Admin Reset — the two cases where ADMIN_RESET must not delete anyone:
 * no account with that email, and a reset invite that is still pending.
 */
describe("bootstrap ADMIN_RESET guards (auth.md § Admin Reset)", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  async function quietBootstrap(): Promise<string[]> {
    const out: string[] = [];
    const log = vi.spyOn(console, "log").mockImplementation((m = "") => void out.push(String(m)));
    const warn = vi.spyOn(console, "warn").mockImplementation((m = "") => void out.push(String(m)));
    try {
      await bootstrap();
    } finally {
      log.mockRestore();
      warn.mockRestore();
    }
    return out;
  }

  async function insertAdmin(email: string) {
    const id = randomBytes(16).toString("hex");
    await db.insert(users).values({
      id,
      email,
      passwordHash: "x",
      role: "admin",
      status: "active",
      failedLoginAttempts: 0,
      isInitialAdmin: false,
      createdAt: new Date().toISOString(),
    });
    return id;
  }

  it("INV-AUTH-002: the ADMIN_RESET invite expires 48 h after its creation", async () => {
    const email = `ttl-reset-${randomBytes(4).toString("hex")}@test.local`;
    await insertAdmin(email);
    process.env.ADMIN_EMAIL = email;
    process.env.ADMIN_RESET = "true";

    await quietBootstrap();

    const [invite] = await db.select().from(invites).where(eq(invites.email, email));
    expect(invite).toBeDefined();
    const H48 = 48 * 60 * 60 * 1000;
    expect(
      Math.abs(Date.parse(invite.expiresAt) - Date.parse(invite.createdAt) - H48),
    ).toBeLessThanOrEqual(5000);
  });

  it("deletes nobody and creates no reset invite when no account has that email", async () => {
    const email = `nobody-${randomBytes(4).toString("hex")}@test.local`;
    const otherId = await insertAdmin(`other-${randomBytes(4).toString("hex")}@test.local`);
    process.env.ADMIN_EMAIL = email;
    process.env.ADMIN_RESET = "true";

    const out = await quietBootstrap();

    expect(await db.select().from(users).where(eq(users.id, otherId))).toHaveLength(1);
    expect(await db.select().from(invites).where(eq(invites.email, email))).toHaveLength(0);
    expect(out.join("\n")).not.toContain("ADMIN RESET");
  });

  it("INV-AUTH-024: skips the reset while a reset invite is pending and asks to remove ADMIN_RESET", async () => {
    const email = `pending-${randomBytes(4).toString("hex")}@test.local`;
    const userId = await insertAdmin(email);
    const now = new Date();
    await db.insert(invites).values({
      id: randomUUID(),
      email,
      tokenHash: randomBytes(32).toString("hex"),
      createdBy: "system",
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
      createdAt: now.toISOString(),
    });
    process.env.ADMIN_EMAIL = email;
    process.env.ADMIN_RESET = "true";
    const usersBefore = await db.select({ id: users.id, status: users.status }).from(users);

    const out = await quietBootstrap();

    // INV-AUTH-024: no account is deleted or changed, no further invite is created.
    expect(await db.select({ id: users.id, status: users.status }).from(users)).toEqual(
      usersBefore,
    );
    expect(await db.select().from(users).where(eq(users.id, userId))).toHaveLength(1);
    expect(await db.select().from(invites).where(eq(invites.email, email))).toHaveLength(1);
    expect(out.join("\n")).toMatch(/remove ADMIN_RESET/);
  });
});

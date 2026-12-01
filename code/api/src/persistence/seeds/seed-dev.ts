/**
 * Dev seed script — creates test users with known passwords.
 * Run: cd code/api && npx tsx src/seed-dev.ts
 *
 * NOT for production. All passwords are "testtesttest".
 */
import { randomUUID } from "crypto";
import { hashPassword } from "../../services/auth.utils.js";
import { db } from "../db.js";
import { users } from "../schema.js";
import { eq } from "drizzle-orm";

const PASSWORD = "testtesttest";

interface SeedUser {
  email: string;
  role: "admin" | "user";
  isInitialAdmin: boolean;
  status: "active" | "locked";
}

const SEED_USERS: SeedUser[] = [
  { email: "admin@test.local", role: "admin", isInitialAdmin: true, status: "active" },
  { email: "user@test.local", role: "admin", isInitialAdmin: false, status: "active" },
  { email: "locked@test.local", role: "admin", isInitialAdmin: false, status: "locked" },
  { email: "deleted@test.local", role: "admin", isInitialAdmin: false, status: "active" },
];

async function upsertUser(user: SeedUser) {
  const existing = await db.select().from(users).where(eq(users.email, user.email)).get();

  const passwordHash = await hashPassword(PASSWORD);

  if (existing) {
    await db
      .update(users)
      .set({ passwordHash, role: user.role, status: user.status })
      .where(eq(users.id, existing.id))
      .run();
    console.log(`[seed] Updated ${user.email}`);
  } else {
    await db
      .insert(users)
      .values({
        id: randomUUID(),
        email: user.email,
        passwordHash,
        role: user.role,
        isInitialAdmin: user.isInitialAdmin,
        status: user.status,
        failedLoginAttempts: 0,
        createdAt: new Date().toISOString(),
      })
      .run();
    console.log(`[seed] Created ${user.email}`);
  }
}

async function seed() {
  for (const user of SEED_USERS) {
    await upsertUser(user);
  }

  // Delete the "deleted" user to simulate a previously-deleted account
  const deletedUser = await db
    .select()
    .from(users)
    .where(eq(users.email, "deleted@test.local"))
    .get();
  if (deletedUser) {
    await db.delete(users).where(eq(users.id, deletedUser.id)).run();
    console.log(`[seed] Deleted deleted@test.local (simulates hard-deleted user)`);
  }

  console.log(`\n[seed] Test accounts (password: ${PASSWORD}):`);
  console.log(`  admin@test.local  — admin, initial admin`);
  console.log(`  user@test.local   — regular user`);
  console.log(`  locked@test.local — locked user (cannot login)`);
  console.log(`  deleted@test.local — deleted (not in DB)`);
}

seed().catch((err) => {
  console.error("[seed] Failed:", err);
  process.exit(1);
});

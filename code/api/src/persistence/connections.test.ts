import { describe, it, expect } from "vitest";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "./db.js";
import { invariantLabels, users } from "./tables.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function insertUser(
  email: string,
  tx: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0],
) {
  await tx.insert(users).values({
    id: randomUUID(),
    email,
    passwordHash: "x",
    role: "user",
    status: "active",
    createdAt: new Date().toISOString(),
  });
}

// libSQL hands its open connection to a transaction and opens a fresh one for the next
// statement. Two consequences are pinned here.
describe("database connections", () => {
  it("foreign keys hold on the fresh connection after a transaction (F-API-178)", async () => {
    await db.transaction(async (tx) => {
      await tx.select().from(users).limit(1);
    });

    await expect(
      db
        .insert(invariantLabels)
        .values({ invariantId: `missing-${randomUUID()}`, key: "k", value: "v" }),
    ).rejects.toThrow();
  });

  // Two requests writing at the same time (two CI jobs reporting) each get a connection; the
  // second write transaction failed at once with SQLITE_BUSY and the request ended in 500.
  it("two overlapping write transactions both succeed", async () => {
    const a = `tx-a-${randomUUID()}@test.local`;
    const b = `tx-b-${randomUUID()}@test.local`;
    const write = (email: string) =>
      db.transaction(async (tx) => {
        await insertUser(email, tx);
        await sleep(30);
      });

    const results = await Promise.allSettled([write(a), write(b)]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await db.select().from(users).where(eq(users.email, b))).toHaveLength(1);
  });

  it("a plain write during an open transaction succeeds", async () => {
    const a = `tx-c-${randomUUID()}@test.local`;
    const b = `plain-${randomUUID()}@test.local`;
    const inTx = db.transaction(async (tx) => {
      await insertUser(a, tx);
      await sleep(30);
    });
    await sleep(5);
    const plain = insertUser(b, db);

    const results = await Promise.allSettled([inTx, plain]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
  });
});

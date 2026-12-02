import { describe, it, expect, vi, beforeEach } from "vitest";
import { randomUUID } from "crypto";

// INV-AUTH-012: a login for an unknown email costs the same Argon2 verify as a wrong password.
// Wall-clock timing is too noisy for a unit test, so the test pins the mechanism instead: one
// verify per attempt, against a hash with the same cost parameters as a real password hash.
vi.mock("argon2", async (importOriginal) => {
  const actual = await importOriginal<typeof import("argon2")>();
  return { ...actual, verify: vi.fn(actual.verify) };
});

import * as argon2 from "argon2";
import { authService } from "./auth.service.js";
import { hashPassword } from "./auth.utils.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";

const costParams = (hash: string) => hash.split("$")[3]; // "m=…,t=…,p=…"

async function loginStatus(email: string, password: string) {
  try {
    await authService.login(email, password);
    return 200;
  } catch (e) {
    return (e as { statusCode?: number }).statusCode;
  }
}

describe("login timing normalization (INV-AUTH-012)", () => {
  beforeEach(() => {
    vi.mocked(argon2.verify).mockClear();
  });

  it("unknown email: 401 after one Argon2 verify against a hash with real cost parameters", async () => {
    const status = await loginStatus(`nobody-${randomUUID()}@test.local`, "any");
    expect(status).toBe(401);
    expect(argon2.verify).toHaveBeenCalledTimes(1);

    const [dummyHash] = vi.mocked(argon2.verify).mock.calls[0];
    const realHash = await hashPassword("SomePassword123!");
    expect(costParams(dummyHash)).toBe(costParams(realHash));
    // A malformed hash would make verify throw at once instead of doing the work.
    await expect(argon2.verify(dummyHash, "any")).resolves.toBe(false);
  });

  it("existing user with a wrong password: 401 after one Argon2 verify, like an unknown email", async () => {
    const email = `alice-${randomUUID()}@test.local`;
    await db.insert(users).values({
      id: randomUUID(),
      email,
      passwordHash: await hashPassword("RightPassword123!"),
      role: "user",
      status: "active",
      createdAt: new Date().toISOString(),
    });

    const status = await loginStatus(email, "WrongPassword123!");
    expect(status).toBe(401);
    expect(argon2.verify).toHaveBeenCalledTimes(1);
  });
});

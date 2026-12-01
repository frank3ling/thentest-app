import { describe, it, expect, beforeAll } from "vitest";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";

/**
 * F-API-098 — server-side session invalidation.
 *
 * Session JWTs carry a `sessionVersion` claim compared against the user's
 * current version on every request. A password change/reset and the admin
 * "log out everywhere" action bump that version, so all previously issued
 * cookies are rejected on their next request.
 */

const PASSWORD = "SecurePassword123!";

async function seedUser(email: string, role: "admin" | "user" = "user") {
  const id = randomBytes(16).toString("hex");
  await db.insert(users).values({
    id,
    email,
    passwordHash: await argon2.hash(PASSWORD),
    role,
    status: "active",
    failedLoginAttempts: 0,
    isInitialAdmin: role === "admin",
    createdAt: new Date().toISOString(),
  });
  return id;
}

async function login(email: string, password = PASSWORD) {
  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const setCookie = res.headers.get("set-cookie") ?? "";
  const cookie = setCookie.match(/session=([^;]+)/)?.[1];
  return cookie as string;
}

function me(cookie: string) {
  return app.request("/api/v1/auth/me", {
    headers: { Cookie: `session=${cookie}` },
  });
}

describe("Session invalidation (F-API-098)", () => {
  beforeAll(async () => {
    await seedUser("sesuser@invalidation.test");
    await seedUser("sesadmin@invalidation.test", "admin");
  });

  it("keeps a fresh session valid", async () => {
    const cookie = await login("sesuser@invalidation.test");
    expect((await me(cookie)).status).toBe(200);
  });

  it("rejects an old session after the user changes their password (REQ-AUTH-022)", async () => {
    const cookie = await login("sesuser@invalidation.test");
    expect((await me(cookie)).status).toBe(200);

    const change = await app.request("/api/v1/auth/password", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: `session=${cookie}` },
      body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "BrandNewPass456!" }),
    });
    expect(change.status).toBe(200);

    // The cookie captured before the change must no longer authenticate.
    const after = await me(cookie);
    expect(after.status).toBe(401);
  });

  it("revokes all sessions via the admin logout-all endpoint", async () => {
    const victimId = await seedUser("sesvictim@invalidation.test");
    const victimCookie = await login("sesvictim@invalidation.test");
    expect((await me(victimCookie)).status).toBe(200);

    const adminCookie = await login("sesadmin@invalidation.test");
    const revoke = await app.request(`/api/v1/admin/users/${victimId}/sessions`, {
      method: "DELETE",
      headers: { Cookie: `session=${adminCookie}` },
    });
    expect(revoke.status).toBe(200);

    // Victim's previously issued cookie is now rejected.
    expect((await me(victimCookie)).status).toBe(401);
    // Admin's own session is unaffected.
    expect((await me(adminCookie)).status).toBe(200);
  });
});

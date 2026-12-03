import { describe, it, expect, beforeAll } from "vitest";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";
import { z } from "zod";
import { app } from "../index.js";
import { db } from "../persistence/db.js";
import { users } from "../persistence/tables.js";
import {
  Invariant,
  InvariantListItem,
  ProtocolEntry,
  ProtocolListItem,
} from "../openapi/registry.js";

// The OpenAPI document is the published contract (openapi.json, CLI types). Each response
// below must match its registered schema exactly: no undeclared keys, no missing keys.

let headers: Record<string, string>;

beforeAll(async () => {
  const email = `contract-${randomBytes(4).toString("hex")}@test.local`;
  const password = "ContractPassword123!";
  await db.insert(users).values({
    id: randomBytes(16).toString("hex"),
    email,
    passwordHash: await argon2.hash(password),
    role: "admin",
    status: "active",
    failedLoginAttempts: 0,
    createdAt: new Date().toISOString(),
  });
  const res = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const cookie = (res.headers.get("set-cookie") ?? "").match(/session=([^;]+)/)?.[1] ?? "";
  headers = { Cookie: `session=${cookie}`, "Content-Type": "application/json" };
});

function strictly(schema: z.ZodObject<z.ZodRawShape>, body: unknown) {
  const result = schema.strict().safeParse(body);
  expect(result.success ? [] : result.error.issues).toEqual([]);
}

type Json = { id: string; data: unknown[] };

async function call(method: string, path: string, body?: unknown): Promise<Json> {
  const res = await app.request(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(res.status).toBeLessThan(300);
  return (await res.json()) as Json;
}

const minimalInvariant = {
  title: "Contract",
  statement: "Contract statement",
  severity: "low",
  assertion: "holds",
  failureIndicator: "breaks",
  referenceUrl: "https://example.com/contract",
};

describe("responses match the published OpenAPI schemas", () => {
  it("invariant: create, get, update, list", async () => {
    const created = await call("POST", "/api/v1/invariants", minimalInvariant);
    strictly(Invariant, created);
    strictly(Invariant, await call("GET", `/api/v1/invariants/${created.id}`));
    strictly(
      Invariant,
      await call("PATCH", `/api/v1/invariants/${created.id}`, { title: "Contract 2" }),
    );
    const list = await call("GET", "/api/v1/invariants?limit=5");
    for (const item of list.data) strictly(InvariantListItem, item);
  });

  it("protocol entry: create, get, list", async () => {
    const inv = await call("POST", "/api/v1/invariants", minimalInvariant);
    const entry = await call("POST", "/api/v1/protocol", { invariantId: inv.id, result: "passed" });
    strictly(ProtocolEntry, entry);
    strictly(ProtocolEntry, await call("GET", `/api/v1/protocol/${entry.id}`));
    const list = await call("GET", `/api/v1/protocol?invariantId=${inv.id}`);
    expect(list.data.length).toBeGreaterThan(0);
    for (const item of list.data) strictly(ProtocolListItem, item);
  });
});

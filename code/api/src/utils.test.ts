import { describe, it, expect, beforeAll } from "vitest";
import {
  resolveCreatedBy,
  resolveCreatedByBatch,
  loadPromptFile,
  toLabelRecord,
  groupLabels,
} from "./utils.js";
import { db } from "./persistence/db.js";
import { systemTokens, users } from "./persistence/tables.js";
import * as argon2 from "argon2";
import { randomBytes } from "crypto";

describe("resolveCreatedBy", () => {
  let userId: string;
  let tokenId: string;

  beforeAll(async () => {
    userId = randomBytes(16).toString("hex");
    await db.insert(users).values({
      id: userId,
      email: "utils-test@test.local",
      passwordHash: await argon2.hash("Password123!"),
      role: "admin",
      status: "active",
      failedLoginAttempts: 0,
      isInitialAdmin: false,
      createdAt: new Date().toISOString(),
    });

    tokenId = randomBytes(16).toString("hex");
    await db.insert(systemTokens).values({
      id: tokenId,
      name: "Utils Test Token",
      tokenHash: randomBytes(32).toString("hex"),
      tokenSuffix: "abcdef",
      createdBy: userId,
      createdAt: new Date().toISOString(),
    });
  });

  it("passes through the mcp-agent sentinel", async () => {
    expect(await resolveCreatedBy("mcp-agent")).toBe("mcp-agent");
  });

  it("resolves a token: id to the token's name", async () => {
    expect(await resolveCreatedBy(`token:${tokenId}`)).toBe("Agent with Utils Test Token");
  });

  it("falls back to the raw id when the token no longer exists", async () => {
    const missing = `token:${randomBytes(16).toString("hex")}`;
    expect(await resolveCreatedBy(missing)).toBe(missing);
  });

  it("resolves a plain user id to their email", async () => {
    expect(await resolveCreatedBy(userId)).toBe("utils-test@test.local");
  });
});

describe("resolveCreatedByBatch", () => {
  it("falls back to the raw id for entries that resolve to nothing", async () => {
    const missingUser = randomBytes(16).toString("hex");
    const result = await resolveCreatedByBatch([missingUser]);
    expect(result.get(missingUser)).toBe(missingUser);
  });
});

// One loader shared by the MCP server and GET /api/v1/prompts/:name, so the two cannot drift.
describe("loadPromptFile", () => {
  it("reads a prompt file from the repo's prompts/ folder", () => {
    expect(loadPromptFile("STORY_REVIEW.md").length).toBeGreaterThan(0);
  });

  it("throws for an unknown prompt file", () => {
    expect(() => loadPromptFile("DOES_NOT_EXIST.md")).toThrow(/not found/);
  });
});

// PR-124, Vorschlag 8 — one way to turn label rows into records.
describe("label helpers (PR-124)", () => {
  it("toLabelRecord turns key/value rows into a record, last value wins", () => {
    expect(toLabelRecord([])).toEqual({});
    expect(
      toLabelRecord([
        { key: "team", value: "core" },
        { key: "env", value: "prod" },
        { key: "team", value: "qa" },
      ]),
    ).toEqual({ team: "qa", env: "prod" });
  });

  it("groupLabels groups rows per owner id", () => {
    const rows = [
      { invariantId: "a", key: "team", value: "core" },
      { invariantId: "b", key: "env", value: "prod" },
      { invariantId: "a", key: "env", value: "dev" },
    ];
    const map = groupLabels(rows, "invariantId");
    expect(map.get("a")).toEqual({ team: "core", env: "dev" });
    expect(map.get("b")).toEqual({ env: "prod" });
    expect(map.get("c")).toBeUndefined();
  });
});

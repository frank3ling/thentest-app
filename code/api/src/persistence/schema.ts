import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";

export const invariants = sqliteTable(
  "invariants",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    statement: text("statement").notNull(),
    status: text("status", { enum: ["pending", "active", "inactive", "archived"] })
      .notNull()
      .default("pending"),
    severity: text("severity", { enum: ["critical", "high", "medium", "low"] }).notNull(),
    precondition: text("precondition"),
    assertion: text("assertion").notNull(),
    failureIndicator: text("failure_indicator").notNull(),
    referenceUrl: text("reference_url").notNull(),
    verificationHint: text("verification_hint"),
    lastTestedAt: text("last_tested_at"),
    lastResult: text("last_result", { enum: ["passed", "failed", "not-testable"] }),
    lastSuccessAt: text("last_success_at"),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by"),
    source: text("source").notNull().default("human"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_invariants_status").on(table.status),
    index("idx_invariants_severity").on(table.severity),
    index("idx_invariants_last_tested_at").on(table.lastTestedAt),
    index("idx_invariants_created_at").on(table.createdAt),
    index("idx_invariants_updated_at").on(table.updatedAt),
  ],
);

export const protocolEntries = sqliteTable(
  "protocol_entries",
  {
    id: text("id").primaryKey(),
    invariantId: text("invariant_id")
      .notNull()
      .references(() => invariants.id),
    result: text("result", { enum: ["passed", "failed", "not-testable"] }).notNull(),
    summary: text("summary"), // markdown description (notes)
    attachments: text("attachments", { mode: "json" }).$type<
      Array<{
        url: string;
        type: "image" | "video" | "log" | "other";
        name?: string;
        sizeBytes?: number;
      }>
    >(),
    testedAt: text("tested_at").notNull(),
    createdBy: text("created_by").notNull(),
    source: text("source").notNull().default("human"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_protocol_invariant_id").on(table.invariantId),
    index("idx_protocol_tested_at").on(table.testedAt),
    index("idx_protocol_result").on(table.result),
  ],
);

export const protocolLabels = sqliteTable(
  "protocol_labels",
  {
    protocolId: text("protocol_id")
      .notNull()
      .references(() => protocolEntries.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value").notNull(),
  },
  (table) => [
    index("idx_protocol_labels_key_value").on(table.key, table.value),
    index("idx_protocol_labels_protocol_id").on(table.protocolId),
    uniqueIndex("idx_protocol_labels_unique").on(table.protocolId, table.key),
  ],
);

export const invariantLabels = sqliteTable(
  "invariant_labels",
  {
    invariantId: text("invariant_id")
      .notNull()
      .references(() => invariants.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value").notNull(),
  },
  (table) => [
    index("idx_labels_key_value").on(table.key, table.value),
    index("idx_labels_invariant_id").on(table.invariantId),
    uniqueIndex("idx_labels_unique").on(table.invariantId, table.key),
  ],
);

// --- Auth tables ---

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["admin", "user"] })
    .notNull()
    .default("user"),
  isInitialAdmin: integer("is_initial_admin", { mode: "boolean" }).notNull().default(false),
  status: text("user_status", { enum: ["active", "locked"] })
    .notNull()
    .default("active"),
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  failedLoginWindowStart: text("failed_login_window_start"),
  lockedUntil: text("locked_until"),
  lastLoginAt: text("last_login_at"),
  // Bumped on password change/reset and admin "log out everywhere" to invalidate
  // all previously issued session JWTs (F-API-098). Carried as a JWT claim.
  sessionVersion: integer("session_version").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const invites = sqliteTable("invites", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdBy: text("created_by").notNull(),
  expiresAt: text("expires_at").notNull(),
  usedAt: text("used_at"),
  createdAt: text("created_at").notNull(),
});

export const systemTokens = sqliteTable("system_tokens", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  tokenSuffix: text("token_suffix").notNull(),
  createdBy: text("created_by").notNull(),
  expiresAt: text("expires_at"),
  revokedAt: text("revoked_at"),
  createdAt: text("created_at").notNull(),
  // Rotation with grace period (PR-104, INV-AUTH-014/015): the previous secret stays valid
  // until previousExpiresAt, so a rotation never has to be a forced outage for whatever is
  // still using the old value.
  previousTokenHash: text("previous_token_hash"),
  previousTokenSuffix: text("previous_token_suffix"),
  previousExpiresAt: text("previous_expires_at"),
  lastUsedAt: text("last_used_at"),
});

export const passwordResets = sqliteTable("password_resets", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  usedAt: text("used_at"),
  createdAt: text("created_at").notNull(),
});

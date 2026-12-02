/**
 * Dev seed script — creates sample invariants across all statuses.
 * Run: cd code/api && npm run seed:invariants (after seed:dev)
 */
import { db } from "../db.js";
import { invariants, protocolEntries, protocolLabels, invariantLabels, users } from "../schema.js";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600_000).toISOString();
}

function daysAgo(d: number): string {
  return new Date(Date.now() - d * 86_400_000).toISOString();
}

// Get the admin user ID for createdBy
const admin = await db.select().from(users).where(eq(users.email, "admin@test.local")).get();
if (!admin) {
  console.error("[seed-invariants] admin@test.local not found. Run seed:dev first.");
  process.exit(1);
}

const ADMIN_ID = admin.id;

interface SeedInvariant {
  /** Seed-local handle; the stored id is a fresh UUID (INV-MGMT-001, F-API-170). */
  key: string;
  title: string;
  statement: string;
  status: "pending" | "active" | "inactive" | "archived";
  severity: "critical" | "high" | "medium" | "low";
  assertion: string;
  failureIndicator: string;
  referenceUrl?: string;
  verificationHint?: string;
  lastTestedAt?: string;
  lastResult?: "passed" | "failed" | "not-testable";
  lastSuccessAt?: string;
  createdAt: string;
  labels?: Record<string, string>;
}

const SEED_DATA: SeedInvariant[] = [
  // --- PENDING (Review) ---
  {
    key: "demo-01",
    title: "Invariant creation requires title",
    statement: "Every invariant MUST have a non-empty title at creation time.",
    status: "pending",
    severity: "high",
    assertion: "POST /api/v1/invariants with empty title returns 400",
    failureIndicator: "Invariant created without title",
    createdAt: hoursAgo(2),
    labels: { layer: "validation", sprint: "s03", team: "backend" },
  },
  {
    key: "demo-02",
    title: "Status transitions follow state machine",
    statement: "Status changes MUST follow the defined state machine transitions.",
    status: "pending",
    severity: "critical",
    assertion: "PATCH /status with invalid transition returns 409",
    failureIndicator: "Invalid status transition accepted",
    verificationHint: "Try pending→inactive (should fail)",
    createdAt: hoursAgo(5),
    labels: {
      layer: "state-machine",
      compliance: "iso-27001",
      sprint: "s02",
      team: "backend",
      priority: "p0",
    },
  },
  {
    key: "demo-03",
    title: "Protocol entries are append-only",
    statement: "Protocol entries MUST NOT be updatable or deletable after creation.",
    status: "pending",
    severity: "critical",
    assertion: "No PUT/PATCH/DELETE endpoint exists for protocol entries",
    failureIndicator: "Protocol entry modified after creation",
    labels: { layer: "data-integrity", compliance: "gdpr" },
    createdAt: hoursAgo(1),
  },
  {
    key: "demo-04",
    title: "Locked accounts cannot authenticate",
    statement: "Users with status 'locked' MUST NOT be able to obtain a session.",
    status: "pending",
    severity: "critical",
    assertion: "POST /auth/login with locked user returns 423",
    failureIndicator: "Locked user receives valid session token",
    createdAt: daysAgo(1),
    labels: {
      layer: "security",
      compliance: "iso-27001",
      sprint: "s01",
      team: "platform",
      priority: "p0",
    },
  },

  // --- ACTIVE ---
  {
    key: "demo-05",
    title: "Invariants cannot be deleted",
    statement: "No DELETE endpoint exists for invariants. Archiving is the only removal mechanism.",
    status: "active",
    severity: "critical",
    assertion: "DELETE /api/v1/invariants/:id returns 405",
    failureIndicator: "Invariant permanently removed from database",
    labels: { layer: "data-integrity", compliance: "gdpr", team: "backend" },
    lastTestedAt: hoursAgo(3),
    lastResult: "passed",
    lastSuccessAt: hoursAgo(3),
    createdAt: daysAgo(7),
  },
  {
    key: "demo-06",
    title: "Source field is immutable",
    statement: "The source field MUST NOT change after creation.",
    status: "active",
    severity: "high",
    assertion: "PATCH /api/v1/invariants/:id with source field ignores it",
    failureIndicator: "Source field changed from 'ai' to 'human' via PATCH",
    labels: { layer: "data-integrity" },
    lastTestedAt: hoursAgo(6),
    lastResult: "passed",
    lastSuccessAt: hoursAgo(6),
    createdAt: daysAgo(4),
  },
  {
    key: "demo-07",
    title: "Session expires after 24 hours",
    statement: "Authentication sessions MUST expire no later than 24 hours after creation.",
    status: "active",
    severity: "high",
    assertion: "Token issued 24h+ ago is rejected with 401",
    failureIndicator: "Expired session still grants access",
    verificationHint: "Create session, advance clock 25h, verify rejection",
    labels: { layer: "security", compliance: "iso-27001", sprint: "s01" },
    lastTestedAt: daysAgo(1),
    lastResult: "failed",
    lastSuccessAt: daysAgo(3),
    createdAt: daysAgo(14),
  },
  {
    key: "demo-08",
    title: "AI-created invariants have source marker",
    statement: "Every invariant created by an agent MUST have source set to 'ai'.",
    status: "active",
    severity: "medium",
    assertion: "Invariant created via system token has source='ai'",
    failureIndicator: "Agent-created invariant has source='human'",
    labels: { layer: "traceability", team: "backend", sprint: "s02", priority: "p1" },
    lastTestedAt: hoursAgo(12),
    lastResult: "passed",
    lastSuccessAt: hoursAgo(12),
    createdAt: daysAgo(3),
  },

  // --- INACTIVE ---
  {
    key: "demo-09",
    title: "Markdown parser handles empty sections",
    statement: "The markdown parser MUST not crash on empty optional sections.",
    status: "inactive",
    severity: "medium",
    assertion: "POST with markdown containing empty Precondition section succeeds",
    failureIndicator: "500 error on empty optional section",
    labels: { layer: "parsing", sprint: "s01" },
    lastTestedAt: daysAgo(5),
    lastResult: "not-testable",
    createdAt: daysAgo(21),
  },
  {
    key: "demo-10",
    title: "Rate limiting after 5 failed attempts",
    statement:
      "After 5 failed login attempts within 15 minutes, the account MUST be temporarily locked.",
    status: "inactive",
    severity: "high",
    assertion: "6th failed attempt returns 423 with lockout duration",
    failureIndicator: "Account not locked after 5 failures",
    labels: {
      layer: "security",
      compliance: "iso-27001",
      team: "platform",
      priority: "p0",
      sprint: "s01",
    },
    lastTestedAt: daysAgo(8),
    lastResult: "passed",
    lastSuccessAt: daysAgo(8),
    createdAt: daysAgo(18),
  },

  // --- ARCHIVED ---
  {
    key: "demo-11",
    title: "Draft status supported",
    statement: "Invariants MUST support a 'draft' status before pending.",
    status: "archived",
    severity: "low",
    assertion: "Status 'draft' is a valid value",
    failureIndicator: "Draft status rejected",
    createdAt: daysAgo(35),
  },
  {
    key: "demo-12",
    title: "OAuth2 login supported",
    statement: "Users MUST be able to authenticate via OAuth2 providers.",
    status: "archived",
    severity: "medium",
    assertion: "GET /auth/oauth2/:provider initiates OAuth flow",
    failureIndicator: "OAuth endpoint not available",
    createdAt: daysAgo(25),
  },
];

async function seed() {
  // Clear existing invariants and protocol entries
  await db.delete(protocolEntries).run();
  await db.delete(invariantLabels).run();
  await db.delete(invariants).run();
  console.log("[seed-invariants] Cleared existing data");

  const idByKey = new Map(SEED_DATA.map((inv) => [inv.key, randomUUID()]));
  const idFor = (key: string): string => {
    const id = idByKey.get(key);
    if (!id) throw new Error(`[seed-invariants] unknown seed key ${key}`);
    return id;
  };

  for (const inv of SEED_DATA) {
    const id = idFor(inv.key);
    await db
      .insert(invariants)
      .values({
        id,
        title: inv.title,
        statement: inv.statement,
        status: inv.status,
        severity: inv.severity,
        assertion: inv.assertion,
        failureIndicator: inv.failureIndicator,
        referenceUrl: inv.referenceUrl ?? "https://example.com/placeholder",
        verificationHint: inv.verificationHint ?? null,
        lastTestedAt: inv.lastTestedAt ?? null,
        lastResult: inv.lastResult ?? null,
        lastSuccessAt: inv.lastSuccessAt ?? null,
        createdBy: ADMIN_ID,
        createdAt: inv.createdAt,
        updatedAt: inv.createdAt,
      })
      .run();
    console.log(`[seed-invariants] Created ${inv.key} → ${id} (${inv.status})`);

    // Insert labels
    if (inv.labels) {
      const labelRows = Object.entries(inv.labels).map(([key, value]) => ({
        invariantId: id,
        key,
        value,
      }));
      for (const row of labelRows) {
        await db.insert(invariantLabels).values(row).run();
      }
      console.log(`  └─ ${Object.keys(inv.labels).length} labels`);
    }
  }

  // Add some protocol entries for active invariants
  const protocols = [
    {
      invariantKey: "demo-05",
      result: "passed" as const,
      testedAt: hoursAgo(3),
      agent: "playwright-reporter",
    },
    {
      invariantKey: "demo-05",
      result: "passed" as const,
      testedAt: daysAgo(1),
      agent: "playwright-reporter",
    },
    {
      invariantKey: "demo-06",
      result: "passed" as const,
      testedAt: hoursAgo(6),
      agent: "api-checker",
    },
    {
      invariantKey: "demo-07",
      result: "failed" as const,
      testedAt: daysAgo(1),
      agent: "session-validator",
    },
    {
      invariantKey: "demo-07",
      result: "passed" as const,
      testedAt: daysAgo(3),
      agent: "session-validator",
    },
    {
      invariantKey: "demo-08",
      result: "passed" as const,
      testedAt: hoursAgo(12),
      agent: "api-checker",
    },
  ];

  for (let i = 0; i < protocols.length; i++) {
    const p = protocols[i];
    const entryId = randomUUID();
    const invariantId = idFor(p.invariantKey);
    const summary =
      p.result === "failed" ? "Session verification failed during validation check" : null;

    await db
      .insert(protocolEntries)
      .values({
        id: entryId,
        invariantId,
        result: p.result,
        summary,
        testedAt: p.testedAt,
        createdBy: ADMIN_ID,
        createdAt: p.testedAt,
      })
      .run();

    await db
      .insert(protocolLabels)
      .values({
        protocolId: entryId,
        key: "agent",
        value: p.agent,
      })
      .run();
    console.log(`[seed-invariants] Protocol: ${p.invariantKey} → ${p.result}`);
  }

  console.log(
    `\n[seed-invariants] Done: ${SEED_DATA.length} invariants, ${protocols.length} protocol entries`,
  );
  console.log(`  Review (pending): ${SEED_DATA.filter((i) => i.status === "pending").length}`);
  console.log(`  Active:           ${SEED_DATA.filter((i) => i.status === "active").length}`);
  console.log(`  Inactive:         ${SEED_DATA.filter((i) => i.status === "inactive").length}`);
  console.log(`  Archived:         ${SEED_DATA.filter((i) => i.status === "archived").length}`);
}

seed().catch((err) => {
  console.error("[seed-invariants] Failed:", err);
  process.exit(1);
});

/**
 * Seed: Mature system (9-12 months, 5 users, 25 agents, high activity).
 * ~300 invariants, ~3000 protocol entries.
 * Run: cd code/api && npx tsx src/seed-mature.ts
 */
import { db } from "../db.js";
import { invariants, protocolEntries, protocolLabels, invariantLabels, users } from "../schema.js";
import { eq } from "drizzle-orm";
import { syncLastResult } from "./sync-last-result.js";
import { randomUUID } from "crypto";

// --- Helpers ---

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600_000).toISOString();
}

function daysAgo(d: number): string {
  return new Date(Date.now() - d * 86_400_000).toISOString();
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function between(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Attachments are same-origin so the frontend loads nothing from another host (INV-COMPL-002,
// F-API-182): the image and log ship in frontend/public, the video path is a placeholder like
// the one in Playground.svelte (not shipped; the player shows its empty state).
function getSeedProtocolDetails(result: "passed" | "failed" | "not-testable", title: string) {
  const isLong = Math.random() > 0.5;
  const lat = between(30, 250);
  if (result === "passed") {
    const summary = isLong
      ? `### Verification Successful\n- All assertions passed cleanly for **${title}**.\n- Latency: \`${lat}ms\`.\n- Payload validation matched schema definition.`
      : `### HTTP 200 OK\n- Verified behavior matches specifications.\n- Latency: \`${lat}ms\`.\n- Database state conforms to constraints.`;
    const attachments =
      Math.random() > 0.8
        ? [
            {
              url: "/playground-sample.svg",
              type: "image" as const,
              name: "success_response.png",
              sizeBytes: 120400,
            },
          ]
        : [];
    return { summary, attachments };
  } else if (result === "failed") {
    const summary = `### Assertion Failure\n- **Expected**: HTTP 200/201 response with correct resource state\n- **Received**: Validation error or invalid response code\n- **Reason**: Assertion condition check failed during automated test runner check on "${title}".\n\n#### Diagnostics\n* Latency: \`${lat}ms\`\n* Connection state: \`active\`\n* Runner: \`PlaywrightRunner-v1.8\``;
    const attachments = [
      {
        url: "/playground-sample.svg",
        type: "image" as const,
        name: "failure_screenshot.png",
        sizeBytes: 154020,
      },
      {
        url: "/playground-sample.webm",
        type: "video" as const,
        name: "failure_recording.mp4",
        sizeBytes: 1048576,
      },
      {
        url: "/seed-sample-log.txt",
        type: "log" as const,
        name: "test_runner.log",
        sizeBytes: 2048,
      },
    ];
    return { summary, attachments };
  } else {
    const summary = `### Target Unreachable\n- **Status**: Network Timeout\n- **Details**: The testing agent could not establish connection to the host server during check of "${title}".\n- **Error Code**: \`ERR_CONNECTION_TIMED_OUT\` after 5000ms.`;
    const attachments = [
      {
        url: "/seed-sample-log.txt",
        type: "log" as const,
        name: "ping_trace.log",
        sizeBytes: 512,
      },
    ];
    return { summary, attachments };
  }
}

// --- Users ---

const admin = await db.select().from(users).where(eq(users.email, "admin@test.local")).get();
if (!admin) {
  throw new Error("Admin user not found for seeding");
}
const user = await db.select().from(users).where(eq(users.email, "user@test.local")).get();
const USER_IDS = [admin.id, user?.id ?? admin.id];
const ADMIN_ID = admin.id;

// --- Agent names ---

const AGENTS = [
  "playwright-reporter",
  "api-checker",
  "session-validator",
  "schema-guard",
  "contract-tester",
  "perf-monitor",
  "auth-prober",
  "data-integrity",
  "endpoint-scanner",
  "response-validator",
  "rate-limit-checker",
  "cors-tester",
  "header-inspector",
  "payload-fuzzer",
  "state-machine-verifier",
  "idempotency-checker",
  "timeout-tester",
  "concurrency-guard",
  "migration-checker",
  "snapshot-differ",
  "log-analyzer",
  "health-checker",
  "cert-validator",
  "encoding-tester",
  "boundary-scanner",
];

// --- Domains and prefixes ---

const DOMAINS: Array<{ prefix: string; scope: string; titles: string[] }> = [
  {
    prefix: "MGMT",
    scope: "api",
    titles: [
      "POST invariant returns 201",
      "PATCH ignores immutable fields",
      "List endpoint respects pagination",
      "Status transition validates state machine",
      "Archived invariants reject updates",
      "Empty title rejected on create",
      "Markdown parser extracts assertion",
      "Labels stored as key-value pairs",
      "Invariant ID format enforced",
      "Source field auto-set for system tokens",
      "Concurrent updates detected",
      "Filter by label key-value works",
      "Statement field required on create",
      "Type enum validated on create",
      "Severity enum validated on create",
      "Scope field is optional",
      "Notes field accepts multiline",
      "Origin field preserved on update",
      "Precondition field optional",
      "Verification hint stored correctly",
      "List returns correct total count",
      "Offset beyond total returns empty",
      "Sorting by createdAt descending",
      "Bulk label update atomic",
      "Empty label value rejected",
      "Max title length enforced (256 chars)",
      "Statement max length enforced (2048)",
      "ID prefix matches feature scope",
      "Counter never reused after delete",
      "JSON response matches OpenAPI schema",
      "updatedAt changes on PATCH",
      "updatedBy tracks editor identity",
      "Status field ignored on PATCH body",
      "Content-Type text/markdown accepted",
      "Content-Type application/json accepted",
      "Unknown content-type returns 415",
      "Empty body returns 400",
      "Malformed JSON returns 400",
      "Rate limiting on write endpoints",
      "GET single invariant returns full object",
    ],
  },
  {
    prefix: "PROT",
    scope: "api",
    titles: [
      "Protocol entries are append-only",
      "Failed result requires notes",
      "Protocol updates lastTestedAt",
      "Protocol rejects unknown invariantId",
      "Not-testable requires notes",
      "Protocol stores agent identifier",
      "Protocol context is optional JSON",
      "lastResult reflects most recent entry",
      "Protocol list filterable by invariantId",
      "Protocol list sorted by testedAt desc",
      "Protocol sessionId stored correctly",
      "Protocol release field stored",
      "Protocol scope field optional",
      "Passed result allows empty notes",
      "Protocol createdAt auto-set",
      "Protocol ID format PROT-nnn",
      "Protocol count per invariant available",
      "Protocol list paginates correctly",
      "Bulk protocol creation not supported",
      "Protocol does not update invariant status",
    ],
  },
  {
    prefix: "AUTH",
    scope: "auth",
    titles: [
      "Locked accounts cannot authenticate",
      "Session expires after 24 hours",
      "Rate limiting after 5 failed attempts",
      "Password minimum 10 characters",
      "Invite tokens expire after 48 hours",
      "System tokens authenticate as service",
      "Logout invalidates session",
      "CORS rejects unknown origins",
      "Password hash uses argon2",
      "Session cookie httpOnly and secure",
      "CSRF token validated on mutations",
      "Admin role required for user management",
      "Initial admin cannot be demoted",
      "Locked user cannot change password",
      "Token revocation immediate",
      "Failed login increments counter",
      "Lock window resets after success",
      "Invite email case-insensitive",
      "Duplicate email rejected on invite",
      "Password change requires current password",
      "Session refresh extends expiry",
      "Concurrent sessions limited per user",
      "API key suffix stored for identification",
      "Token expiry enforced server-side",
      "Brute force detection per IP",
    ],
  },
  {
    prefix: "RET",
    scope: "database",
    titles: [
      "Archived invariants never auto-deleted",
      "Protocol entries never deleted",
      "User deletion anonymizes references",
      "Audit log entries permanent",
      "Backup includes all tables",
      "Soft-delete preserves foreign keys",
      "Retention policy configurable per tenant",
      "Export includes archived items",
      "GDPR deletion anonymizes not deletes",
      "Database vacuum does not remove data",
    ],
  },
  {
    prefix: "UI",
    scope: "frontend",
    titles: [
      "Tab badge shows unseen items",
      "Detail view reflects current status",
      "Editor preserves content on error",
      "Hash routing supports deep links",
      "Login form validates client-side",
      "Error messages are user-friendly",
      "Loading states shown during fetch",
      "Empty states guide the user",
      "Keyboard navigation works throughout",
      "Focus management on route change",
      "Timestamps use relative format",
      "Badge colors match severity",
      "Table rows are keyboard accessible",
      "Modal traps focus correctly",
      "Dark mode contrast ratios pass WCAG",
    ],
  },
];

// Weight severities realistically
function pickSeverity(): "critical" | "high" | "medium" | "low" {
  const r = Math.random();
  if (r < 0.1) return "critical"; // 10%
  if (r < 0.35) return "high"; // 25%
  if (r < 0.7) return "medium"; // 35%
  return "low"; // 30%
}

// --- Generate statements ---

function makeStatement(title: string): string {
  const verbs = ["MUST", "MUST NOT", "MUST always", "MUST never"];
  return `The system ${pick(verbs)} ensure that: ${title.toLowerCase()}.`;
}

// --- Seed logic ---

async function seed() {
  await db.delete(protocolLabels).run();
  await db.delete(protocolEntries).run();
  await db.delete(invariantLabels).run();
  await db.delete(invariants).run();
  console.log("[seed-mature] Cleared existing data");

  // Distribution for a mature system
  // pending: recent agent discoveries (still flowing in)
  // active: bulk of the system (well-established invariants)
  // inactive: temporarily paused (refactoring, feature flags)
  // archived: obsolete after pivots, removed features
  const statusDistribution: Array<{
    status: "pending" | "active" | "inactive" | "archived";
    count: number;
  }> = [
    { status: "pending", count: 20 },
    { status: "active", count: 150 },
    { status: "inactive", count: 40 },
    { status: "archived", count: 90 },
  ];

  let globalIndex = 0;
  const allInvariants: Array<{ id: string; status: string; createdAt: string; title: string }> = [];

  // Flatten all titles
  const allTitles: Array<{ prefix: string; scope: string; title: string }> = [];
  for (const domain of DOMAINS) {
    for (const title of domain.titles) {
      allTitles.push({ prefix: domain.prefix, scope: domain.scope, title });
    }
  }

  for (const { status, count } of statusDistribution) {
    for (let i = 0; i < count; i++) {
      const template = allTitles[globalIndex % allTitles.length];
      globalIndex++;

      const id = randomUUID();
      const severity = pickSeverity();
      const createdBy = pick(USER_IDS);

      // Timing spread over 12 months
      let createdAt: string;
      if (status === "pending") {
        createdAt = hoursAgo(between(1, 120)); // last 5 days
      } else if (status === "active") {
        createdAt = daysAgo(between(7, 330)); // spread over almost a year
      } else if (status === "inactive") {
        createdAt = daysAgo(between(30, 300));
      } else {
        createdAt = daysAgo(between(60, 360)); // archived = oldest
      }

      // Last test data
      let lastTestedAt: string | null = null;
      let lastResult: "passed" | "failed" | "not-testable" | null = null;
      let lastSuccessAt: string | null = null;

      if (status === "active") {
        lastTestedAt = hoursAgo(between(1, 72)); // checked within last 3 days
        const r = Math.random();
        lastResult = r > 0.9 ? "failed" : r > 0.95 ? "not-testable" : "passed";
        if (lastResult === "passed") {
          lastSuccessAt = lastTestedAt;
        } else if (lastResult === "failed") {
          lastSuccessAt = daysAgo(between(1, 14));
        }
      } else if (status === "inactive") {
        lastTestedAt = daysAgo(between(5, 60)); // last check before deactivation
        lastResult = pick(["passed", "passed", "failed", "not-testable"]);
        if (lastResult === "passed") lastSuccessAt = lastTestedAt;
      }

      const titleStr =
        template.title +
        (globalIndex > allTitles.length ? ` (v${Math.ceil(globalIndex / allTitles.length)})` : "");
      let statement = makeStatement(template.title);
      let assertion = `Automated verification: ${template.title.toLowerCase()}`;
      let failureIndicator = `Violation: ${template.title.toLowerCase()}`;
      let precondition: string | null = null;
      let verificationHint: string | null = null;

      const isLongText = Math.random() < 0.2;
      if (isLongText) {
        statement += "\n\n**Note:** Spec details must match standard OpenAPI schemas.";
        assertion = `Verify that:
1. HTTP Response is \`200 OK\` or \`201 Created\`
2. Body matches schema:
\`\`\`json
{
  "status": "success",
  "data": {}
}
\`\`\``;
        failureIndicator = `Failure signs:
* Response latency > 500ms.
* Database connection timed out.

| Condition | Action | Severity |
| :--- | :--- | :--- |
| Gateway Timeout | Alert Team | Critical |
| Slow Response | Log Warning | High |`;
        precondition = `* System environment variable \`NODE_ENV\` is set to \`production\`.
* Database contains at least 100 historical logs.`;
        verificationHint = `Use this command to trigger checking:
\`\`\`bash
npm run verify -- --id=${id}
\`\`\``;
      }

      await db
        .insert(invariants)
        .values({
          id,
          title: titleStr,
          statement,
          status,
          severity,
          assertion,
          failureIndicator,
          referenceUrl: `https://example.com/test/${id}`,
          precondition,
          verificationHint,
          createdBy,
          createdAt,
          updatedAt: createdAt,
          lastTestedAt,
          lastResult,
          lastSuccessAt,
        })
        .run();

      allInvariants.push({ id, status, createdAt, title: titleStr });

      // Add random labels (0 to 5)
      const labelCount = between(0, 5);
      if (labelCount > 0) {
        const possibleKeys = [
          "team",
          "layer",
          "compliance",
          "priority",
          "sprint",
          "environment",
          "domain",
          "component",
        ];
        const possibleValues: Record<string, string[]> = {
          team: ["backend", "frontend", "platform", "security", "qa", "devops"],
          layer: ["api", "ui", "database", "auth", "validation", "state-machine", "data-integrity"],
          compliance: ["gdpr", "iso-27001", "soc2", "hipaa"],
          priority: ["p0", "p1", "p2", "p3"],
          sprint: ["s01", "s02", "s03", "s04", "s05"],
          environment: ["production", "staging", "development", "testing"],
          domain: ["billing", "onboarding", "monitoring", "reporting", "settings"],
          component: ["auth", "api", "ui", "worker", "cache", "database"],
        };
        const shuffledKeys = [...possibleKeys].sort(() => Math.random() - 0.5);
        const chosenKeys = shuffledKeys.slice(0, labelCount);
        const labelRows = chosenKeys.map((key) => ({
          invariantId: id,
          key,
          value: pick(possibleValues[key]),
        }));
        await db.insert(invariantLabels).values(labelRows).run();
      }
    }
  }

  console.log(`[seed-mature] Created ${globalIndex} invariants`);

  // Generate ~3000 protocol entries
  // Active invariants: 15-25 entries each (checked regularly for months)
  // Inactive: 5-10 entries (before deactivation)
  const activeInvs = allInvariants.filter((i) => i.status === "active");
  const inactiveInvs = allInvariants.filter((i) => i.status === "inactive");
  let protocolCount = 0;

  for (const inv of activeInvs) {
    const entryCount = between(15, 25);
    for (let i = 0; i < entryCount; i++) {
      const testedAt = hoursAgo(between(1, 720)); // spread over 30 days
      const r = Math.random();
      const result: "passed" | "failed" | "not-testable" =
        r > 0.92 ? "failed" : r > 0.97 ? "not-testable" : "passed";

      const entryId = `PROT-${String(++protocolCount).padStart(5, "0")}`;
      const agentName = pick(AGENTS);
      const sessId = Math.random() > 0.5 ? randomUUID() : null;
      const releaseVer = Math.random() > 0.7 ? `v1.${between(0, 24)}.${between(0, 99)}` : null;
      const details = getSeedProtocolDetails(result, inv.title);

      await db
        .insert(protocolEntries)
        .values({
          id: entryId,
          invariantId: inv.id,
          result,
          testedAt,
          createdBy: ADMIN_ID,
          summary: details.summary,
          attachments: details.attachments,
          createdAt: testedAt,
        })
        .run();

      await db
        .insert(protocolLabels)
        .values({
          protocolId: entryId,
          key: "agent",
          value: agentName,
        })
        .run();

      if (sessId) {
        await db
          .insert(protocolLabels)
          .values({
            protocolId: entryId,
            key: "session",
            value: sessId,
          })
          .run();
      }
      if (releaseVer) {
        await db
          .insert(protocolLabels)
          .values({
            protocolId: entryId,
            key: "release",
            value: releaseVer,
          })
          .run();
      }
    }
  }

  for (const inv of inactiveInvs) {
    const entryCount = between(5, 10);
    for (let i = 0; i < entryCount; i++) {
      const testedAt = daysAgo(between(30, 200));
      const entryId = `PROT-${String(++protocolCount).padStart(5, "0")}`;
      const agentName = pick(AGENTS);

      const resVal = pick(["passed", "passed", "passed", "failed"] as const);
      const details = getSeedProtocolDetails(resVal, inv.title);

      await db
        .insert(protocolEntries)
        .values({
          id: entryId,
          invariantId: inv.id,
          result: resVal,
          testedAt,
          createdBy: ADMIN_ID,
          summary: details.summary,
          attachments: details.attachments,
          createdAt: testedAt,
        })
        .run();

      await db
        .insert(protocolLabels)
        .values({
          protocolId: entryId,
          key: "agent",
          value: agentName,
        })
        .run();
    }
  }

  await syncLastResult();
  console.log(`[seed-mature] Created ${protocolCount} protocol entries`);
  console.log(`\n[seed-mature] Summary (mature system, ~12 months):`);
  console.log(`  Pending:   ${statusDistribution[0].count}`);
  console.log(`  Active:    ${statusDistribution[1].count}`);
  console.log(`  Inactive:  ${statusDistribution[2].count}`);
  console.log(`  Archived:  ${statusDistribution[3].count}`);
  console.log(`  Total:     ${globalIndex}`);
  console.log(`  Protocols: ${protocolCount}`);
}

seed().catch((err) => {
  console.error("[seed-mature] Failed:", err);
  process.exit(1);
});

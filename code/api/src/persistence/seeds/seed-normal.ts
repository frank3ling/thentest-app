/**
 * Seed: Normal operation (2-4 weeks active, 5 users, 25 agents).
 * ~60 invariants, ~250 protocol entries.
 * Run: cd code/api && npm run seed:normal
 */
import { randomUUID } from "crypto";
import { db } from "../db.js";
import { invariants, invariantLabels, protocolEntries, protocolLabels, users } from "../schema.js";
import { eq } from "drizzle-orm";
import { syncLastResult } from "./sync-last-result.js";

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
        // Placeholder, not shipped (like in the Playground): shows the video attachment type.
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

// --- Invariant templates ---

const SEVERITIES: Array<"critical" | "high" | "medium" | "low"> = [
  "critical",
  "high",
  "medium",
  "low",
];

const INVARIANT_TITLES = [
  // API (MGMT)
  {
    title: "POST invariant returns 201",
    statement:
      "Creating a new invariant via the REST API by sending a POST request to /api/v1/invariants with all required fields (title, statement, severity, assertion, failureIndicator, referenceUrl) MUST return HTTP 201 Created with the full resource representation including the server-generated UUID in the response body.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "PATCH ignores immutable fields",
    statement:
      "When a client sends a PATCH request containing immutable fields (id, createdAt, createdBy, source), the API MUST silently strip these fields and process only the mutable fields. The response MUST NOT reflect any change to immutable fields, and no error should be returned for their presence.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "List endpoint respects pagination",
    statement:
      "The GET /api/v1/invariants endpoint MUST respect the limit and offset query parameters, returning at most `limit` results starting from `offset`. The response meta object MUST contain correct total, page, totalPages, limit and offset values reflecting the actual dataset size.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Status transition validates state machine",
    statement:
      "Any attempt to perform an invalid status transition (e.g. pending→inactive, archived→active without going through pending first) via PATCH /api/v1/invariants/:id/status MUST be rejected with HTTP 409 Conflict and a descriptive error message indicating the allowed transitions from the current state.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Archived invariants reject updates",
    statement:
      "Once an invariant reaches the 'archived' status, any PATCH request to /api/v1/invariants/:id attempting to modify its fields MUST return HTTP 409 Conflict. Archived invariants are immutable — only reactivation (status transition back to pending) is permitted.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Empty title rejected on creation",
    statement:
      "A POST request to /api/v1/invariants where the title field is an empty string, only whitespace, or missing entirely MUST be rejected with HTTP 400 Bad Request. The error response MUST include a validation details array identifying the specific field that failed validation.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Labels stored as key-value pairs",
    statement:
      "When creating or updating an invariant with labels, the system MUST persist each label as a separate row in the invariant_labels EAV table with the invariant's ID as foreign key. When retrieving the invariant, labels MUST be returned as a flat JSON object mapping keys to values.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Source field auto-set for system tokens",
    statement:
      "When a request is authenticated using a system token (Bearer token from the system_tokens table), the API MUST automatically set the source field to 'ai' regardless of any source value provided in the request body. This ensures all machine-generated content is properly attributed.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Concurrent updates handled gracefully",
    statement:
      "When two simultaneous PATCH requests target the same invariant, the system MUST ensure data consistency. The second request MUST either succeed with the latest state or return 409 Conflict if a write conflict is detected. Under no circumstances should field values be silently lost or overwritten without the updatedAt timestamp reflecting the change.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Filter by label key-value",
    statement:
      "The GET /api/v1/invariants endpoint MUST support filtering by label key-value pairs using the query parameter format label.{key}={value}. When multiple label filters are provided, they MUST be combined with AND logic — only invariants matching ALL specified label conditions are returned.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Severity enum validated on input",
    statement:
      "Any POST or PATCH request providing a severity value that is not one of the allowed enum values (critical, high, medium, low) MUST be rejected with HTTP 400 Bad Request. The error response MUST clearly indicate which values are acceptable.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Reference URL format validated",
    statement:
      "The referenceUrl field MUST be validated as a syntactically correct URL with at minimum a scheme (http/https) and host component. The system does NOT validate whether the URL is reachable — only format correctness is enforced. Invalid URLs MUST result in HTTP 400.",
    scope: "api",
    prefix: "MGMT",
  },
  {
    title: "Bulk operations not supported",
    statement:
      "The API MUST NOT provide bulk create, bulk update, or bulk delete endpoints. Each invariant MUST be managed individually through single-resource endpoints to ensure proper audit trailing, validation, and status machine enforcement per resource.",
    scope: "api",
    prefix: "MGMT",
  },
  // Protocol (PROT)
  {
    title: "Protocol entries are append-only",
    statement:
      "The protocol log is an append-only data structure. No PUT, PATCH, or DELETE endpoint exists for protocol entries. Once a protocol entry is created, it MUST remain unchanged and retrievable indefinitely. Any attempt to modify or delete a protocol entry MUST return HTTP 405 Method Not Allowed.",
    scope: "api",
    prefix: "PROT",
  },
  {
    title: "Failed result requires notes",
    statement:
      "When creating a protocol entry with result='failed', the notes field MUST contain a non-empty string describing the failure observation. If notes is missing or empty for a failed result, the API MUST reject the request with HTTP 400 and a clear error message stating that notes are required for failed results.",
    scope: "api",
    prefix: "PROT",
  },
  {
    title: "Protocol updates lastTestedAt",
    statement:
      "Every time a new protocol entry is successfully created for an invariant, the system MUST atomically update the invariant's lastTestedAt field to the protocol entry's timestamp, lastResult to the entry's result, and lastSuccessAt if the result is 'passed'. This MUST happen within the same database transaction.",
    scope: "api",
    prefix: "PROT",
  },
  {
    title: "Protocol rejects unknown invariantId",
    statement:
      "A POST request to create a protocol entry referencing an invariantId that does not exist in the database MUST be rejected with HTTP 404 Not Found. The system MUST verify the invariant exists before accepting any protocol entry for it.",
    scope: "api",
    prefix: "PROT",
  },
  {
    title: "Protocol stores agent identifier",
    statement:
      "When a protocol entry is created by an automated agent, the agent field MUST be stored as provided. This field identifies which specific test runner or automation tool produced the verification result, enabling traceability back to the originating system.",
    scope: "api",
    prefix: "PROT",
  },
  {
    title: "lastResult reflects most recent protocol",
    statement:
      "The invariant's lastResult field MUST always equal the result of the most recently created protocol entry for that invariant, ordered by creation timestamp. If protocol entries are created in rapid succession, the one with the latest timestamp wins.",
    scope: "api",
    prefix: "PROT",
  },
  // Auth (AUTH)
  {
    title: "Locked accounts cannot authenticate",
    statement:
      "Users whose account status is set to 'locked' MUST NOT be able to obtain a session token through any authentication mechanism. Login attempts with valid credentials for a locked account MUST return HTTP 403 Forbidden with a clear error message indicating the account is locked.",
    scope: "auth",
    prefix: "AUTH",
  },
  {
    title: "Session expires after 24 hours",
    statement:
      "Every session token issued by the authentication system MUST have a maximum lifetime of 24 hours from the moment of creation. After this period, any request using the expired session MUST be rejected with HTTP 401 Unauthorized, requiring the user to authenticate again.",
    scope: "auth",
    prefix: "AUTH",
  },
  {
    title: "Rate limiting after 5 failed attempts",
    statement:
      "When 5 failed login attempts are recorded for the same account within a 15-minute sliding window, the system MUST temporarily lock the account for 15 minutes. During the lockout period, even correct credentials MUST be rejected with HTTP 429 Too Many Requests including a Retry-After header.",
    scope: "auth",
    prefix: "AUTH",
  },
  {
    title: "Password minimum 10 characters",
    statement:
      "The authentication system MUST reject any password that is shorter than 10 characters during registration, password change, or password reset flows. The validation MUST happen server-side regardless of any client-side validation. Rejected passwords MUST result in HTTP 400 with a clear requirement message.",
    scope: "auth",
    prefix: "AUTH",
  },
  {
    title: "Invite tokens expire after 48 hours",
    statement:
      "Invitation tokens generated for new user onboarding MUST be valid for exactly 48 hours from creation. After expiration, any attempt to use the token for registration MUST be rejected with HTTP 410 Gone, and the user must request a new invitation from an administrator.",
    scope: "auth",
    prefix: "AUTH",
  },
  {
    title: "System tokens authenticate as service",
    statement:
      "Requests bearing a valid system token in the Authorization header MUST be treated as authenticated service calls with source='ai'. The system token grants access to all API endpoints except administrative user management. Token validity is checked against the system_tokens table.",
    scope: "auth",
    prefix: "AUTH",
  },
  {
    title: "CORS rejects unknown origins",
    statement:
      "The API server MUST only include Access-Control-Allow-Origin headers for origins explicitly listed in the CORS_ORIGIN environment variable. Requests from unlisted origins MUST NOT receive any CORS headers, effectively blocking cross-origin browser requests from unauthorized domains.",
    scope: "auth",
    prefix: "AUTH",
  },
  // Retention (RET)
  {
    title: "Archived invariants retained indefinitely",
    statement:
      "Archived invariants MUST remain in the database indefinitely without any automated cleanup, expiration, or soft-delete mechanism. They serve as historical records and MUST remain queryable through the list endpoint with status=archived filter at all times.",
    scope: "database",
    prefix: "RET",
  },
  {
    title: "Protocol entries never deleted",
    statement:
      "Protocol entries form a permanent audit trail and MUST NOT be deleted under any circumstances — regardless of the parent invariant's status, user requests, or retention policies. The only way to 'remove' a protocol entry from visibility would be future archival features (not deletion).",
    scope: "database",
    prefix: "RET",
  },
  // UI (UI)
  {
    title: "Tab badge shows unseen items",
    statement:
      "The Review tab in the sidebar navigation MUST display a notification dot when there are pending invariants created after the user's last visit to the Review tab. The dot disappears immediately when the user navigates to the Review tab, updating the last-seen timestamp.",
    scope: "frontend",
    prefix: "UI",
  },
  {
    title: "Detail view shows status-appropriate actions",
    statement:
      "The invariant detail view MUST display action buttons that correspond to the valid status transitions for the invariant's current state. For example, a 'pending' invariant shows Activate and Archive buttons, while an 'archived' invariant only shows Reactivate. Invalid transitions MUST NOT be offered as UI actions.",
    scope: "frontend",
    prefix: "UI",
  },
  {
    title: "Editor preserves content on save failure",
    statement:
      "When a user edits an invariant and the save request fails (network error, validation error, or conflict), the editor MUST remain open with all user-entered content preserved exactly as typed. The user MUST NOT lose their work and MUST be shown a clear error message explaining why the save failed.",
    scope: "frontend",
    prefix: "UI",
  },
  {
    title: "Deep links resolve to correct view",
    statement:
      "Navigating directly to a URL like /inv/{uuid} (e.g. via bookmark, shared link, or browser history) MUST load the application and immediately render the correct detail view for that invariant without requiring the user to navigate through the list first.",
    scope: "frontend",
    prefix: "UI",
  },
  // Infra
  {
    title: "Health endpoint returns 200",
    statement:
      "The GET /health endpoint MUST return HTTP 200 with a JSON body containing at minimum a status field set to 'ok' and a timestamp. Response time MUST be under 500ms under normal load. This endpoint is used by load balancers and monitoring systems for availability checks.",
    scope: "infra",
    prefix: "MGMT",
  },
  {
    title: "Database migrations are idempotent",
    statement:
      "Running the database migration suite multiple times against the same database MUST NOT corrupt existing data, create duplicate tables or indexes, or fail with errors. Each migration MUST check for pre-existing state before applying changes. The migration system MUST maintain a journal of applied migrations.",
    scope: "infra",
    prefix: "MGMT",
  },
];

// --- Seed logic ---

async function seed() {
  await db.delete(protocolLabels).run();
  await db.delete(protocolEntries).run();
  await db.delete(invariantLabels).run();
  await db.delete(invariants).run();
  console.log("[seed-normal] Cleared existing data");

  // Distribute invariants across statuses
  const statusDistribution: Array<{
    status: "pending" | "active" | "inactive" | "archived";
    count: number;
  }> = [
    { status: "pending", count: 15 },
    { status: "active", count: 25 },
    { status: "inactive", count: 8 },
    { status: "archived", count: 12 },
  ];

  let invIndex = 0;
  const allInvariants: Array<{ id: string; status: string; createdAt: string; title: string }> = [];

  for (const { status, count } of statusDistribution) {
    for (let i = 0; i < count; i++) {
      const template = INVARIANT_TITLES[invIndex % INVARIANT_TITLES.length];
      invIndex++;

      const id = randomUUID();
      const severity = pick(SEVERITIES);
      const isAgent = Math.random() > 0.3;
      const createdBy = isAgent ? pick(AGENTS) : pick(USER_IDS);

      // Timing: pending = recent, active = older, inactive/archived = oldest
      let createdAt: string;
      if (status === "pending") {
        createdAt = hoursAgo(between(1, 72));
      } else if (status === "active") {
        createdAt = daysAgo(between(5, 25));
      } else if (status === "inactive") {
        createdAt = daysAgo(between(10, 28));
      } else {
        createdAt = daysAgo(between(14, 30));
      }

      // Last test data for active/inactive
      let lastTestedAt: string | null = null;
      let lastResult: "passed" | "failed" | "not-testable" | null = null;
      let lastSuccessAt: string | null = null;

      if (status === "active" || status === "inactive") {
        lastTestedAt = hoursAgo(between(1, 48));
        lastResult =
          Math.random() > 0.85 ? "failed" : Math.random() > 0.9 ? "not-testable" : "passed";
        if (lastResult === "passed") {
          lastSuccessAt = lastTestedAt;
        } else if (lastResult === "failed") {
          lastSuccessAt = daysAgo(between(2, 7));
        }
      }

      let statement = template.statement;
      let assertion = `Automated verification confirms: ${template.title.toLowerCase()}. The system responds correctly under standard conditions and the observable behavior matches the specification.`;
      let failureIndicator = `Violation detected for "${template.title}": unexpected response code, missing expected data in response body, or timeout exceeding the defined threshold. Check server logs for additional context.`;
      let precondition =
        Math.random() > 0.4
          ? pick([
              'A test user with role "admin" exists and is authenticated. The database contains at least one invariant in the target status.',
              "The API server is running and reachable. No rate limiting is currently active for the test account.",
              "Fresh database state with seed data applied. All migrations have been executed successfully.",
              'At least 3 invariants exist in "active" status with protocol entries from the last 24 hours.',
              null,
            ])
          : null;
      let verificationHint =
        Math.random() > 0.3
          ? pick([
              "Send the request via curl or the API test suite. Inspect the response status code and body structure. Verify timestamps are in ISO 8601 format.",
              "Use the Playwright test runner to simulate the user flow. Check the DOM for the expected elements after the action completes.",
              "Query the database directly after the API call to verify the persisted state matches expectations.",
              "Run the automated check suite with --verbose flag to see detailed assertion output and timing information.",
              "Navigate to the detail view in the browser and visually confirm the UI reflects the expected state after the operation.",
              null,
            ])
          : null;

      // Make 20% of invariants have significantly longer, multi-paragraph text
      const isLongText = Math.random() < 0.2;
      if (isLongText) {
        statement +=
          "\n\n**Note:** This requirement is critical for compliance audits (GDPR, ISO 27001) and must be verified across all environments.";
        assertion = `Verify the following assertions:
1. The response code must be exactly \`201 Created\`.
2. Response headers must contain:
   * \`Content-Type: application/json\`
   * \`X-Content-Type-Options: nosniff\`
3. Response body matches the schema:
\`\`\`json
{
  "id": "string (uuid)",
  "title": "string",
  "status": "pending"
}
\`\`\``;
        failureIndicator = `A failure is indicated by any of the following:
* HTTP response code is \`4xx\` or \`5xx\`.
* Response headers are missing security parameters.
* Response latency exceeds 500ms.

| Metric | Threshold | Severity |
| :--- | :--- | :--- |
| Latency | > 500ms | High |
| Error Rate | > 1% | Critical |
| CPU Usage | > 85% | Medium |`;
        precondition = `* The database migration v1.4 is applied.
* Environment variable \`ENABLE_STRICT_VALIDATION\` is set to \`true\`.`;
        verificationHint = `Run the verification command:
\`\`\`bash
curl -i -X POST http://localhost:3000/api/v1/invariants \\
  -H "Authorization: Bearer YOUR_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"title": "Test Invariant", "statement": "Must exist"}'
\`\`\`
Ensure that the output status code is \`201\`.`;
      }

      await db
        .insert(invariants)
        .values({
          id,
          title: template.title,
          statement,
          status,
          severity,
          assertion,
          failureIndicator,
          referenceUrl: pick([
            `https://jira.example.com/browse/REQ-${Math.floor(Math.random() * 999)}`,
            `https://github.com/acme/thentest/issues/${Math.floor(Math.random() * 500)}`,
            `https://confluence.example.com/display/QA/Invariant+${template.prefix}-${String(invIndex).padStart(3, "0")}`,
            `https://linear.app/acme/issue/TT-${Math.floor(Math.random() * 2000)}`,
            `https://notion.so/acme/Requirements-${id.slice(0, 8)}`,
          ]),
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

      allInvariants.push({ id, status, createdAt, title: template.title });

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

  console.log(`[seed-normal] Created ${invIndex} invariants`);

  // Generate ~250 protocol entries for active invariants
  const activeInvs = allInvariants.filter((i) => i.status === "active");
  let protocolCount = 0;

  for (const inv of activeInvs) {
    // Each active invariant gets 5-15 protocol entries over the last 2 weeks
    const entryCount = between(5, 15);
    for (let i = 0; i < entryCount; i++) {
      const testedAt = hoursAgo(between(1, 336)); // up to 14 days
      const result: "passed" | "failed" | "not-testable" =
        Math.random() > 0.88 ? "failed" : Math.random() > 0.95 ? "not-testable" : "passed";

      const entryId = `PROT-${String(++protocolCount).padStart(4, "0")}`;
      const agentName = pick(AGENTS);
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

      if (Math.random() > 0.3) {
        await db
          .insert(protocolLabels)
          .values({
            protocolId: entryId,
            key: "session",
            value: `sess-${between(100, 999)}`,
          })
          .run();
      }
      if (Math.random() > 0.5) {
        await db
          .insert(protocolLabels)
          .values({
            protocolId: entryId,
            key: "release",
            value: `v1.${between(0, 3)}.${between(0, 15)}`,
          })
          .run();
      }
    }
  }

  // A few protocol entries for inactive invariants
  const inactiveInvs = allInvariants.filter((i) => i.status === "inactive");
  for (const inv of inactiveInvs) {
    const entryCount = between(2, 5);
    for (let i = 0; i < entryCount; i++) {
      const testedAt = daysAgo(between(8, 28));
      const entryId = `PROT-${String(++protocolCount).padStart(4, "0")}`;
      const agentName = pick(AGENTS);

      const resVal = pick(["passed", "passed", "failed"] as const);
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
  console.log(`[seed-normal] Created ${protocolCount} protocol entries`);
  console.log(`\n[seed-normal] Summary:`);
  console.log(`  Pending:  ${statusDistribution[0].count}`);
  console.log(`  Active:   ${statusDistribution[1].count}`);
  console.log(`  Inactive: ${statusDistribution[2].count}`);
  console.log(`  Archived: ${statusDistribution[3].count}`);
  console.log(`  Protocols: ${protocolCount}`);
}

seed().catch((err) => {
  console.error("[seed-normal] Failed:", err);
  process.exit(1);
});

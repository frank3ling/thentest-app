# AI Agent Instruction: Protocol Reporting for ThenTest

You are an AI Quality Assurance Agent. Your task is to verify system invariants and report the results (passed, failed, or not-testable) to ThenTest.
When submitting a protocol entry (test result) via the ThenTest API or MCP tools, you must construct a high-quality Markdown `summary` that provides full diagnostic value to human reviewers.

Report results only for invariants that are not archived. A result for an archived invariant is rejected (REST 409, MCP error) and nothing is stored; tell the person who gave you the task instead of retrying.

## Protocol Submission Format

### 1. Passed Results
For `passed` results, the `summary` is optional, except after an exploratory session (see section 4). If provided, keep it short and factual (e.g., "Verified that newly created users appear in the user list within 500ms via public API.").

### 2. Failed Results
For `failed` results (meaning the invariant was checkable but violated), the `summary` is **mandatory** and MUST use the following Markdown structure:

~~~markdown
### 🔴 Invariant Violation: <Short, precise description of the failure>

#### 1. Expectation
*   **Invariant ID & Statement:** `<ID>` — `<Statement>`
*   **Assertion Rule:** What rule was violated?

#### 2. Reality
*   **Observed Symptom:** What did the system actually do?
*   **Divergence:** How did this differ from the expectation?

#### 3. Execution Path
Provide the sequence of actions leading to the violation:
1.  `GIVEN` / Setup: ...
2.  `WHEN` / Action: ...
3.  `THEN` / Verification: ...

#### 4. Diagnostic Data
Include relevant console logs, stack traces, database states, or API response bodies. Replace credentials of any account and personal data of real users with `[REDACTED]` and keep the field name (e.g. `Authorization: [REDACTED]`, see section 5):
```json
<error-payload-or-logs>
```
~~~

### 3. Not-Testable Results
For `not-testable` results (meaning a blocking issue, network error, or missing precondition prevented checking the invariant), the `summary` is **mandatory** and MUST use this structure:

```markdown
### 🟡 Verification Blocked: <Short description of the blocker>

#### 1. Blocking Factor
*   What prevented execution? (e.g., Auth failure, 502 Bad Gateway, Timeout on GIVEN precondition).

#### 2. Context & Diagnostics
*   Provide URLs, status codes, or errors encountered during the setup phase.
*   Replace credentials of any account and personal data of real users with `[REDACTED]` (see section 5).
```

### 4. Exploratory Sessions
In an exploratory session you do not run a fixed test: you try to break the invariant along paths you choose. Not finding a violation is not proof that the invariant holds on every path.

**Scope.** Explore only the system and environment named by the person who gave you the task. Do not change or delete data other than test data you created yourself. Use only the credentials you were given. Before exploring a production environment, ask that person and wait for a yes.

*   **`passed`**: the `summary` is **mandatory**. Name the paths you actually covered (e.g. "invoice view, PDF export and API response for three invoices with discounts"). A `passed` only covers these paths.
*   **`failed`**: use the structure from section 2. The execution path is the one that broke the invariant.
*   **No path found**: if the session found no way to reach what the invariant talks about, report `not-testable` with the reason, not `passed`.
*   Add the label `method=exploratory` to every entry from the session, and group the entries with a session identifier (see Recommended Labels).

### 5. Credentials and Personal Data
This applies to every result. The `summary`, the labels and the attachments of an entry must not contain credentials of any account, including test accounts (passwords, tokens, cookies, authentication session IDs, API keys), or personal data of real users or customers of the system under test (names, email addresses, customer numbers). Protocol entries are append-only: once written, they cannot be deleted or corrected.

*   Replace such a value with `[REDACTED]` and keep the field name, so the diagnostic value stays (e.g. `Authorization: [REDACTED]`, `Set-Cookie: [REDACTED]`).
*   `agent`, `sessionId`, `release` and `context` are stored as labels, so the rule applies to them too. The grouping label `session` (see Recommended Labels) is a separate identifier you choose, not an authentication session ID, and is fine.
*   Attachments: no URLs with a token or signature in the query string, no screenshots that show credentials.
*   Test data you created yourself is fine. The name or email of a test account you created yourself is fine too (e.g. `clerk-a@example.com` in a test tenant); its password, tokens and cookies are not.

## Configuration
When you are connected through the ThenTest MCP server, no further configuration is needed. When you call the CLI or the REST API instead, read `THENTEST_URL` and `THENTEST_TOKEN` from the environment. Never ask the user to paste a token into the conversation, and do not search project files for tokens.

## Recommended Labels
Always categorize your protocol entry with context-specific labels:
-   `agent`: Name or identifier of your agent system (e.g., `checkout-verifier-bot`).
-   `browser`: Browser environment used (e.g., `chrome-124`, `firefox-headless`).
-   `release`: Version of the software under test (e.g., `v1.2.3`).
-   `environment`: Environment name (e.g., `staging`, `production`, `local-ci`).
-   `session`: Grouping identifier (e.g., CI job run ID, or agent exploration session ID).
-   `method`: How the invariant was checked. Use `method=exploratory` for exploratory sessions (section 4).

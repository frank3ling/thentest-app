# AI Prompt Templates & Coding Workflows

ThenTest prompts are designed to seamlessly guide AI assistants through the lifecycle of writing, verifying, and diagnosing invariants. These templates are stored under the [`prompts/`](../prompts) directory of the repository. A running instance also serves them to connected agents as MCP prompts (`draft_invariants`, `migrate_testcases`, `reporting_instructions`, `analyze_failures`, `explain_invariant`) and via `GET /api/v1/prompts/<name>`.

## Typical AI Assisted QA Lifecycle

The workflow consists of five main phases:

### 1. Story Review & Invariant Drafting
When planning a new user story or reviewing requirements:
*   👉 Use the **[Story Review Prompt](../prompts/STORY_REVIEW.md)**.
*   **What it does:** Analyzes your requirements or code logic and outputs suggested invariants formatted in JSON for direct entry into ThenTest.

### 2. Migrating Legacy Tests
If you have an existing codebase with legacy spreadsheets, Cucumber features, or manual test case lists:
*   👉 Use the **[Migration Prompt](../prompts/MIGRATION.md)**.
*   **What it does:** Extracts timeless business invariants from legacy test files, filtering out temporary UI/step definitions.

### 3. Protocol Verification & Reporting
When an AI agent runs checks and needs to report results back to ThenTest:
*   👉 Use the **[Protocol Reporting Prompt](../prompts/PROTOCOL_REPORTING.md)**.
*   **What it does:** Instructs the assistant on how to structure high-value verification summaries (Expectation, Reality, Execution Path, and Diagnostics) for `failed` and `not-testable` results.

### 4. Failure Diagnosis & Root-Cause Analysis
If a system invariant is violated and your tests fail:
*   👉 Use the **[Failure Diagnosis Prompt](../prompts/FAILURE_ANALYSIS.md)**.
*   **What it does:** Helps a developer or AI assistant isolate the regression, query database or server logs, and suggest an actionable fix.

### 5. Explaining Invariants to Stakeholders
To explain technical assertions to product owners or business analysts:
*   👉 Use the **[Invariant Explanation Prompt](../prompts/INVARIANT_EXPLANATION.md)**.
*   **What it does:** Translates low-level code rules and assertions into human-readable technical and business breakdowns.

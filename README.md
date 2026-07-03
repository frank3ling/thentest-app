# ThenTest — Invariant-Based Test Management for AI Coding Assistants & CI/CD

> 🇩🇪 [Deutsche Version (README.de.md)](README.de.md)

**ThenTest** is a lightweight, on-premises test management system designed from the ground up for **AI coding assistants** (like Cursor, Copilot, or custom MCP workflows) and modern CI/CD pipelines.

Instead of writing and maintaining fragile step-by-step test scripts, ThenTest focuses entirely on **invariants** — the assertions about your system that must always remain true, regardless of the user path or execution strategy.

---

## The Paradigm: Invariants vs. Test Cases

Traditional testing defines **how** to test (Given → When → Then). This macro-like approach constrains AI tools. When you force a coding assistant to follow a rigid script, you are using it as an expensive macro recorder rather than a smart helper.

ThenTest cuts out the path. We only care about the **what** — the invariant itself.

For example, instead of describing how to navigate to a user table, click a button, and verify a list, you declare:
> **Invariant:** A newly created user must always be visible in the user list.

Your AI assistant or pipeline determines the best verification strategy (via UI, API, or database) and simply reports the outcome to ThenTest. If your frontend layout changes, the verification logic adapts, while the invariant itself remains stable.

---

## Core Features for AI-Assisted Testing

- **Decoupled Verification**: Define the truth once, and verify it using AI assistants, automated Playwright/Vitest pipelines, or manual spot checks. You can switch strategies without altering the invariant.
- **Run History & Logs**: Track verification runs over time. See at a glance which invariants are currently failing, without digging through cluttered CI/CD terminal logs.
- **Agentic Native**: Designed for machine consumption. Out-of-the-box API support and a native Model Context Protocol (MCP) server to hook ThenTest directly into your LLM coding environment.
- **Zero-Data-Leak On-Prem**: Spin it up locally in seconds. All data stays on your machine using a local SQLite database (or optional PostgreSQL backend). No third-party data processor agreements (AVVs) needed.

---

## Quickstart: Run ThenTest with Docker

Start ThenTest locally with a single Docker command:

```bash
docker run -d \
  -p 3000:3000 \
  -v $(pwd)/data:/app/data \
  thentest/app
```

Once running, navigate to `http://localhost:3000` to access the dashboard and generate your API tokens.

### Reporting a Test Result

You can log verification runs from any script or pipeline with a simple JSON payload:

```bash
curl -X POST http://localhost:3000/api/v1/protocol \
  -H "Authorization: Bearer <your-api-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "invariantId": "inv-1234-abcd",
    "result": "passed",
    "labels": {
      "release": "v1.2.0",
      "environment": "staging",
      "runner": "github-actions"
    }
  }'
```

If a run fails, supply a markdown `summary` containing stack traces or test context to easily inspect the failure inside the ThenTest UI.

---

## Workflow & AI Prompts for Coding Assistants

ThenTest is designed to fit seamlessly into automated and AI-assisted QA workflows. The typical lifecycle looks like this:

1. **Drafting Invariants**: When planning a feature or reviewing requirements, use the **[Story Review & Invariant Drafting Prompt](prompts/STORY_REVIEW.md)** to generate invariants directly in JSON format.
2. **Integrating Pipelines**: Integrate via standard HTTP requests. When the server is running, the raw schema is exposed at `http://localhost:3000/api/v1/openapi.json`. You can inspect the API endpoints statically in the codebase at [registry.ts](code/api/src/openapi/registry.ts).
3. **Verifying & Reporting**: In automated CI/CD pipelines (like Playwright or Vitest), report results directly to the API endpoint. For interactive manual/AI testing in coding assistants, use the **[Protocol Reporting Prompt](prompts/PROTOCOL_REPORTING.md)** to construct structured test summaries.
4. **Failure Diagnosis**: When an invariant is violated, use the **[Failure Diagnosis Prompt](prompts/FAILURE_ANALYSIS.md)** to help an assistant isolate the regression, analyze server/DB state, and suggest a fix.
5. **Explaining & Aligning**: Use the **[Invariant Explanation Prompt](prompts/INVARIANT_EXPLANATION.md)** to generate human-readable technical breakdowns of any invariant for team discussions.

*Note: For migrating existing test suites, check out the **[Migration Prompt](prompts/MIGRATION.md)** to extract business invariants from legacy test files.*

---

## License & Fair Source

ThenTest is licensed under the [Fair Source License (FSL)](LICENSE). The core tool is permanently free and completely unlimited for individual and team use.

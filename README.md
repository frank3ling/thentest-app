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

## Quickstart

### 1. Start ThenTest
Start the ThenTest server locally via Docker:

```bash
docker run -d \
  -p 3000:3000 \
  -v $(pwd)/data:/app/data \
  -e JWT_SECRET="$(openssl rand -hex 32)" \
  -e ADMIN_EMAIL=admin@example.com \
  ghcr.io/frank3ling/thentest-app-free
```

`JWT_SECRET` is required in production (min. 32 chars) — without it the container exits.
On first start ThenTest prints a one-time invite link for the `ADMIN_EMAIL` account to
the container logs:

```bash
docker logs thentest-app | grep -i invite
```

Open that link to set the admin password, then navigate to `http://localhost:3000` to
access the dashboard and generate your API tokens.

### 2. Make Your AI Assistants Ready to Work
Connect your coding assistants to ThenTest using the Model Context Protocol:
*   👉 **[MCP Setup Guide](docs/mcp.md)** — Guide to connecting AI coding assistants via Stdio bridge or direct HTTP/SSE.
*   👉 **[AI Prompt Templates](docs/prompting.md)** — Instructions on how to use AI prompt templates for drafting invariants, logging test results, and diagnosing failures.

### 3. Report Test Results via CLI
To report verification outcomes from your local scripts, test suites (Vitest, Playwright), or CI/CD pipelines, use the official `@thentest/cli`:
*   👉 **[CLI Usage Guide](../cli/README.md)** — Learn how to install and run the CLI (e.g. `thentest report` or `thentest invariants list`).

For custom HTTP integrations, reference the OpenAPI specification directly at `http://localhost:3000/api/v1/openapi.json` or inspect [openapi.json](openapi.json).

---

## License & Fair Source

ThenTest is licensed under the [Fair Source License (FSL)](LICENSE). The core tool is permanently free and completely unlimited for individual and team use.

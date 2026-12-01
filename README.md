# ThenTest — Invariant-Based Test Management for AI Coding Assistants & CI/CD

> 🇩🇪 [Deutsche Version (README.de.md)](README.de.md)

**ThenTest** is a self-hosted register for **invariants** — statements about your system that must
always hold true — and a log of every check against them. ThenTest does not run tests itself: your
AI coding assistants, CI pipelines or human testers verify the invariants however they like and
report the outcome. ThenTest keeps track of what must be true, who checked it, when, and with what
result.

---

## Why Invariants

The name says it: in **Given → When → Then**, the *Then* is what actually matters — the outcome
that must hold. ThenTest keeps the *Then* and leaves the *Given* and *When* to whoever verifies it.

Step-by-step test cases describe **how** to test: open this page, click that button, expect this
list. They break whenever the UI changes, and they turn an AI assistant into an expensive macro
recorder. An invariant describes only **what** must be true:

> **Invariant:** A newly created user must always be visible in the user list.

How it is verified — through the UI, the API or the database — is up to whoever checks it, and it
can change without touching the invariant. Unit tests keep protecting developers from regressions in
their own code; invariants protect your users from a system that quietly stops keeping its promises,
and they survive rewrites. The two coexist.

---

## How It Works

1. **Draft** — an agent (via MCP or the CLI) or a person proposes invariants, for example from a
   user story or a legacy test suite. New invariants start as `pending`.
2. **Review** — a human approves them in the web UI. Agents cannot activate, deactivate or archive
   invariants; that decision stays with people.
3. **Verify** — agents, CI jobs or testers check the active invariants and report `passed`,
   `failed` or `not-testable`, with a structured summary for anything that is not green.
4. **Track** — the dashboard shows which promises currently hold and which are failing, backed by
   an append-only history of every result.

---

## Features

- **Agent-native**: a built-in Model Context Protocol (MCP) server, a CLI and a REST API with an
  OpenAPI contract — agents work with ThenTest directly from your coding environment or pipeline.
- **Human-in-the-loop by design**: agents draft and report; only people approve, deactivate or
  archive. Everything an agent creates is marked as AI-generated.
- **Decoupled verification**: define the truth once and check it with AI assistants, Playwright or
  Vitest suites, or manual spot checks — switch strategies without changing the invariant.
- **Append-only history**: verification results can never be edited or deleted, and invariants are
  archived instead of deleted.
- **Self-hosted, no data leaves your machine**: one container, one embedded SQLite file, no
  telemetry, no third-party data processing agreements (DPAs) needed.

---

## Quickstart

### 1. Start ThenTest
Start the ThenTest server locally via Docker:

```bash
docker run -d \
  --name thentest-app \
  -p 3000:3000 \
  -v thentest-data:/app/data \
  -e JWT_SECRET="$(openssl rand -hex 32)" \
  -e ADMIN_EMAIL=admin@example.com \
  ghcr.io/frank3ling/thentest-app
```

`JWT_SECRET` is required (min. 32 characters) — without it the container exits on start.
Data lives in the Docker volume `thentest-data` and survives container updates.

### 2. Create the Admin Account
On first start ThenTest prints a one-time invite (valid for 48 hours) for the `ADMIN_EMAIL`
account to the container logs:

```bash
docker logs thentest-app
```

Open the path from the `Open in browser:` line of the `INITIAL ADMIN INVITE` box on your instance,
e.g. `http://localhost:3000/invite/<token>`, and set the admin password. Then sign in
at `http://localhost:3000` and create API keys under **Settings → API keys**.

Prefer Docker Compose? Clone this repository, then run:

```bash
JWT_SECRET="$(openssl rand -hex 32)" ADMIN_EMAIL=admin@example.com docker compose up -d
```

### 3. Make Your AI Assistants Ready to Work
Connect your coding assistants to ThenTest using the Model Context Protocol:
*   👉 **[MCP Setup Guide](docs/mcp.md)** — connect AI coding assistants via the instance's Streamable HTTP endpoint or the local stdio server of the CLI.
*   👉 **[AI Prompt Templates](docs/prompting.md)** — Instructions on how to use AI prompt templates for drafting invariants, logging test results, and diagnosing failures.

### 4. Report Test Results via CLI
To report verification outcomes from your local scripts, test suites (Vitest, Playwright), or CI/CD pipelines, use the official `@thentest/cli`:
*   👉 **CLI Usage Guide** — install and run the CLI (e.g. `thentest report` or `thentest invariants list`).

For custom HTTP integrations, reference the OpenAPI specification directly at `http://localhost:3000/api/v1/openapi.json` or inspect [openapi.json](openapi.json).

---

## Configuration

All settings are environment variables of the container.

| Variable | Default | Purpose |
|---|---|---|
| `JWT_SECRET` | — (required) | Signs session cookies. At least 32 characters; the server refuses to start without it. |
| `ADMIN_EMAIL` | `setup@thentest.local` | Account that receives the one-time admin invite on first start. |
| `DATABASE_PATH` | `/app/data/invariants.db` | SQLite file (inside the `thentest-data` volume). |
| `API_PORT` | `3000` | HTTP port inside the container. |
| `CORS_ORIGIN` | — | Comma-separated list of extra browser origins allowed to call the API. `*` is rejected. |
| `TRUST_PROXY` | `false` | Set to `true` behind a reverse proxy so client IPs are read from `X-Forwarded-For`. |
| `ROLES_ENABLED` | `false` | `true`: users invited later become plain users without access to user and API-key management (the first admin stays admin). Roles cannot be changed afterwards. |
| `ADMIN_RESET` | `false` | Admin recovery, see below. |

### Backup

All data lives in one SQLite file in the `thentest-data` volume. Back it up by copying the volume
while the container is stopped, or online with
a throwaway container that shares the volume (the app image ships without the `sqlite3` CLI):

```bash
docker run --rm --volumes-from thentest-app alpine \
  sh -c "apk add --no-cache sqlite >/dev/null && sqlite3 /app/data/invariants.db '.backup /app/data/backup.db'"
```

### Troubleshooting

- **The admin invite expired (48 h) before it was used**: restart the container
  (`docker restart thentest-app`). As long as no user exists, every start prints a fresh invite.
- **Locked out of the admin account**: start once with `ADMIN_RESET=true`. This removes the admin
  account (its past actions stay in the history, attributed to a deleted user) and prints a new
  invite for `ADMIN_EMAIL`. Remove the variable again afterwards.
- **Docker Compose**: Compose builds the image from this repository and names the volume
  `<project>_thentest-data`, so it does not share data with a container started via `docker run`.

---

## Contributing

Issues are welcome, pull requests are not accepted — see [CONTRIBUTING.md](CONTRIBUTING.md). Security
issues: please report them privately as described in [SECURITY.md](SECURITY.md).

---

## License & Fair Source

ThenTest is licensed under the [Functional Source License, FSL-1.1-Apache-2.0](LICENSE) — a Fair Source license that converts to Apache 2.0 two years after each release. The core tool is permanently free and completely unlimited for individual and team use.

### Pro (planned)

A paid tier for compliance-heavy teams (SSO, audit log, signed exports) is planned but not available. This repository contains the complete free version — no feature gates, no limits. Interested in Pro? Let us know in [GitHub Discussions](https://github.com/frank3ling/thentest-app/discussions).

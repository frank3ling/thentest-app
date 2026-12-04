# ThenTest — self-hosted invariant register and test oracle for AI agents and CI

[![License: FSL-1.1-Apache-2.0](https://img.shields.io/badge/License-FSL--1.1--Apache--2.0-blue.svg)](LICENSE)

ThenTest is a self-hosted register for **invariants** — statements about your system that must
always hold — and an append-only log of every check against them. ThenTest does not run tests: AI
coding assistants, CI pipelines or people verify the invariants and report `passed`, `failed` or
`not-testable` via **MCP** or the **REST API**.

**At a glance**

| | |
|---|---|
| Deployment | one Docker container, on-prem, no telemetry |
| Storage | embedded SQLite file |
| Interfaces | web UI, MCP server (`/mcp`, Streamable HTTP), REST API (OpenAPI) |
| Agent guardrails | agents draft, edit and report; only people change an invariant's status |
| License | FSL-1.1-Apache-2.0, no paid tier, no feature gate |

## Why invariants instead of test cases

In **Given → When → Then**, the *Then* is the outcome that must hold. Many *Thens* do not depend
on the path that led there:

```gherkin
Given a clerk of tenant A is signed in
When they open the case list
Then they see only cases of tenant A
```

Generalised, this becomes an invariant:

> A user never sees data of another tenant — not in the list, search, direct link, export or API.

The acceptance criterion checks one path. The invariant applies to all of them, and points to the
tests the story never asked for.

| | UI test case | Invariant |
|---|---|---|
| Describes | steps on one path | a state that must hold |
| Survives a UI redesign | rarely | yes |
| Readable for product owners | one at a time, not hundreds | yes, all of them |
| Grows | with every story | slowly |

Test cases do not go away, they move one level down. ThenTest keeps the top level:

| Level | Question | Changes when |
|---|---|---|
| **Invariant** | What must always hold? | the domain changes |
| Scenarios (outside ThenTest) | Which paths do we check? | features are added |
| Execution (outside ThenTest) | Unit test, Playwright, exploratory session | UI or tooling changes |

### A test oracle for exploratory testing and AI agents

The agile testing quadrants (Marick; Crispin/Gregory) sort tests by whether they face the business
or the technology, and whether they support the team or critique the product. Business-facing
checks of a *Then* sit in **Q2** and are usually automated: the test itself is the artefact. **Q3**,
for example exploratory testing, leaves session notes and bug reports, but nothing that is checked
again next time.

An invariant gives such a session an **oracle**, a way to tell right from wrong. Without a stated
oracle, an AI agent exploring an application falls back to generic heuristics and mostly finds
crashes and console errors. With an invariant it has a statement to try to break, and its finding
is a `failed` result against a known ID with a summary, not a free-form note someone has to map
first. A handful of invariants gives an agent a clear target; hundreds of step-by-step test cases
bury it in paths.

Not finding a violation is not proof. A `passed` from an exploratory session names the paths it
covered in its summary, and a session that found no path to the invariant reports `not-testable`
([reporting rules](prompts/PROTOCOL_REPORTING.md)).

## How it works

1. **Draft** — an agent (MCP, REST API) or a person proposes invariants. They start as `pending`.
2. **Review** — a person activates them in the web UI. Agents cannot change an invariant's
   status (activate, deactivate, archive, reactivate); everything an agent creates is marked as
   AI-generated.
3. **Verify** — agents, CI jobs or testers report `passed`, `failed` or `not-testable`, with a
   summary for anything that is not `passed`. Agents are also instructed to add one to a `passed`
   from an exploratory session.
4. **Track** — the dashboard shows which invariants hold. Results are **append-only**, invariants
   are archived instead of deleted.

Invariants carry free **labels** (key-value pairs) for filtering. There is no separate project
field: if one instance covers several systems, use the label key `project` (e.g. `project=webshop`).
Agents are instructed to use the same key.

![Dashboard: latest result of all active invariants, violated invariants, pending review](docs/images/dashboard.png)

![Invariant detail: statement, assertion, failure indicator and recent verification runs](docs/images/invariant.png)

## Quickstart (Docker)

```bash
docker run -d \
  --name thentest-app \
  -p 127.0.0.1:3000:3000 \
  -v thentest-data:/app/data \
  -e JWT_SECRET="$(openssl rand -hex 32)" \
  -e ADMIN_EMAIL=admin@example.com \
  ghcr.io/frank3ling/thentest-app:v0.2.1
```

The image is built for **`linux/amd64`** only. On arm64 hosts (Apple Silicon, Raspberry Pi,
Graviton) it runs only under emulation, or build it yourself from this repository.

On first start the container log (`docker logs thentest-app`) shows a one-time admin invite, valid
for 48 hours. Open the path from its `Open in browser:` line, e.g.
`http://localhost:3000/invite/<token>`, and set the password. API keys for agents and CI are created
under **Settings → API keys**.

With Docker Compose, from a clone of this repository:

```bash
JWT_SECRET="$(openssl rand -hex 32)" ADMIN_EMAIL=admin@example.com docker compose up -d
```

**Next steps:** connect AI assistants via [MCP](docs/mcp.md), or report results from scripts and CI
through the REST API ([openapi.json](openapi.json), also served at `/api/v1/openapi.json`): one
`POST /api/v1/protocol` per result, with an API key as Bearer token. Results for an archived
invariant are rejected with `409`.

## Connecting AI agents (MCP server, prompts)

ThenTest serves the **Model Context Protocol** at `/mcp`. Claude Code, Cursor and other MCP clients
connect over HTTP with an API key as Bearer token ([setup](docs/mcp.md)):

```bash
claude mcp add --transport http thentest http://localhost:3000/mcp \
  --header "Authorization: Bearer <your-api-key>"
```

The MCP tools cover drafting, reading and updating invariants and creating and reading protocol
entries (`create_invariant`, `list_invariants`, `create_protocol_entry`, …). Status changes are not
among them. Agents without MCP use the REST API; the reporting guidance they need is served at
`/api/v1/prompts/reporting_instructions`. It tells them to read the instance URL from `THENTEST_URL`
and the API key from `THENTEST_TOKEN`, so set both in the agent's environment.

The instance ships **five prompt templates** that tell an agent what a good invariant or a useful
failure report looks like, served as MCP prompts and
via `GET /api/v1/prompts/<name>`: `draft_invariants` (from a user story), `migrate_testcases` (from
existing test cases), `reporting_instructions` (structure of `failed` and `not-testable` summaries,
and what an exploratory session reports), `analyze_failures` and `explain_invariant`.

The templates are plain Markdown in [`prompts/`](prompts/) and ship with the image, so they always
match the running version. Details: [MCP → Prompts](docs/mcp.md#prompts).

## Configuration

All settings are environment variables of the container.

| Variable | Default | Purpose |
|---|---|---|
| `JWT_SECRET` | — (required) | Signs session cookies. At least 32 characters; the server refuses to start without it. |
| `ADMIN_EMAIL` | `setup@thentest.local` (Compose: `admin@example.com`) | Email the one-time admin invite is bound to. The invite is printed to the container log, no email is sent. The address can be changed when redeeming the invite. |
| `DATABASE_PATH` | `/app/data/invariants.db` | SQLite file (inside the `thentest-data` volume). |
| `API_PORT` | `3000` | HTTP port inside the container. |
| `CORS_ORIGIN` | — | Comma-separated list of extra browser origins allowed to call the API. `*` is rejected. |
| `TRUST_PROXY` | `false` | Set to `true` behind a reverse proxy: the client IP is the rightmost `X-Forwarded-For` entry, the one your proxy appended, if it is a valid IP address; otherwise the socket address is used. Only when the port is reachable **through the proxy alone** — otherwise clients can put any address there. Allowed: `true`, `false` or empty (= `false`); any other value stops the start. |
| `ROLES_ENABLED` | `false` | `true`: users invited later become plain users without access to user and API-key management (the first admin stays admin). Roles cannot be changed afterwards. |
| `ADMIN_RESET` | `false` | Admin recovery, see below. |
| `NODE_ENV` | `production` (set by the image) | `development` or `test` turn off `Secure` cookies and allow a self-generated `JWT_SECRET`; do not use them in operation. |
| `THENTEST_VERSION` | `v0.2.1` | Docker Compose only: tag of the image `ghcr.io/frank3ling/thentest-app`. |

### HTTPS

ThenTest itself speaks plain HTTP, and the examples above publish port 3000 on **`127.0.0.1`
only**. To reach it from other machines, put a reverse proxy that terminates TLS in front (Caddy,
nginx, Traefik) and set `TRUST_PROXY=true`:

- **Proxy on the same host:** keep `127.0.0.1:3000:3000` and point the proxy at `localhost:3000`.
- **Proxy in its own container:** put both containers in one Docker network, point the proxy at
  `thentest-app:3000` and drop the `ports` mapping.

The session cookie carries the **`Secure`** flag unless `NODE_ENV` is `development` or `test` (the
image sets `production`): browsers send it only over HTTPS or to `localhost`, so logging in over
plain HTTP from another host does not work. API keys travel as Bearer tokens, so send them over
HTTPS as well.

### Backup

All data lives in one SQLite file in the `thentest-data` volume. Copy the volume while the container
is stopped, or back it up online with a throwaway container that writes to the current host
directory (the app image has no `sqlite3` CLI):

```bash
docker run --rm --volumes-from thentest-app -v "$PWD":/backup alpine \
  sh -c "apk add --no-cache sqlite >/dev/null && sqlite3 /app/data/invariants.db '.backup /backup/thentest-backup.db'"
```

### Upgrade

1. Back up first (see [Backup](#backup)) and read the
   [release notes](https://github.com/frank3ling/thentest-app/releases). Coming from v0.1.x:
   v0.2.0 changed API responses that scripts and CI jobs may rely on, and stops the start if
   `TRUST_PROXY` is set to anything other than `true`, `false` or empty.
2. Pull the new image: `docker pull ghcr.io/frank3ling/thentest-app:v0.2.1`
3. Recreate the container with the **same volume** and the **same `JWT_SECRET`** (a new secret
   signs every user out). The running container still holds it:
   `docker inspect thentest-app --format '{{range .Config.Env}}{{println .}}{{end}}' | grep '^JWT_SECRET='`

   ```bash
   docker rm -f thentest-app
   docker run -d --name thentest-app -p 127.0.0.1:3000:3000 -v thentest-data:/app/data \
     -e JWT_SECRET="<same secret as before>" -e ADMIN_EMAIL=<admin email> \
     ghcr.io/frank3ling/thentest-app:v0.2.1
   ```

   With Docker Compose, from the same directory (or with the same `-p` project name) as before, so
   the same volume is used. Every Compose command needs `JWT_SECRET`, `pull` included:

   ```bash
   export JWT_SECRET="<same secret as before>" ADMIN_EMAIL=<admin email> THENTEST_VERSION=v0.2.1
   docker compose pull && docker compose up -d
   ```
4. Check the start log (`docker logs thentest-app`) for `Migrations completed`. Database migrations
   run on every start; if one fails, the container stops instead of serving on an inconsistent
   schema.

Migrations only run forward. Once the new version has started on your data, there is no way back
to the old version except restoring the backup from step 1.

### Restore

1. Stop the container: `docker stop thentest-app`
2. Copy the backup over `invariants.db` in the volume and delete `invariants.db-wal` and
   `invariants.db-shm` if present, e.g. with a throwaway container (backup file in the current
   host directory):

   ```bash
   docker run --rm --volumes-from thentest-app -v "$PWD":/backup alpine \
     sh -c "cp /backup/thentest-backup.db /app/data/invariants.db && chown 1000:1000 /app/data/invariants.db && rm -f /app/data/invariants.db-wal /app/data/invariants.db-shm"
   ```

3. Start it again: `docker start thentest-app`

This applies to a backup made with `.backup` above. If you copied the stopped volume instead, copy
back all files of that copy, including `-wal`/`-shm`.

### Troubleshooting

- **Admin invite expired**: `docker restart thentest-app`. As long as no user exists, every start
  prints a fresh invite.
- **Locked out of the admin account**: recreate the container once with `ADMIN_RESET=true` and
  `ADMIN_EMAIL` set to the admin account's **current** email (the volume keeps the data):

  ```bash
  docker rm -f thentest-app
  docker run -d --name thentest-app -p 127.0.0.1:3000:3000 -v thentest-data:/app/data \
    -e JWT_SECRET="<same secret as before>" -e ADMIN_EMAIL=<admin email> -e ADMIN_RESET=true \
    ghcr.io/frank3ling/thentest-app:v0.2.1
  ```

  This removes that account (its past actions stay in the history, attributed to a deleted user)
  and prints a new invite. If no account has that email, nothing happens. **Recreate the container
  without `ADMIN_RESET` before the next restart after the new invite is redeemed** — otherwise the
  restart removes the new admin again.
- **Docker Compose** pulls the published image (`THENTEST_VERSION`, default `v0.2.1`) and names the
  volume `<project>_thentest-data`, so it shares no data with a container started via `docker run`.

## Contributing & security

Issues are welcome, pull requests are not accepted ([CONTRIBUTING.md](CONTRIBUTING.md)). Report
security issues privately ([SECURITY.md](SECURITY.md)).

## License

[Functional Source License, FSL-1.1-Apache-2.0](LICENSE): each release becomes Apache 2.0 two years
after it is published. There is no paid tier and no feature gate — this repository is the whole tool.

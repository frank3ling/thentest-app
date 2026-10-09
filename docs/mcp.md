# Model Context Protocol (MCP) Setup Guide

This guide describes how to connect your AI coding assistants to ThenTest over the Model Context
Protocol, so they can look up invariants, draft new ones and report verification results.

First create an **API key** in the ThenTest UI under **Settings → API keys**. Agents authenticate
with it as a Bearer token. Everything created with an API key is marked as AI-generated, and API
keys cannot change an invariant's status — approving, deactivating and archiving stay with people
in the UI.

## Connection Methods

### 1. Direct HTTP (recommended)

Every ThenTest instance serves MCP over **Streamable HTTP** at `/mcp`. Nothing needs to be installed.

*   **Endpoint URL:** `http://localhost:3000/mcp`
*   **HTTP header:** `Authorization: Bearer <your-api-key>`

**Claude Code:**

```bash
claude mcp add --transport http thentest http://localhost:3000/mcp \
  --header "Authorization: Bearer <your-api-key>"
```

**Cursor and other clients with an `mcp.json`** (e.g. `.cursor/mcp.json` in your project):

```json
{
  "mcpServers": {
    "thentest": {
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer <your-api-key>" }
    }
  }
}
```

### 2. Local stdio server (via the CLI)

For clients that only support command-based (stdio) MCP servers, the
`@thentest/cli` includes a local stdio server. It
relays every MCP message unchanged to your instance's `/mcp` endpoint, so tools and prompts are always
exactly those of the instance.

*   **Command:** `npx -y @thentest/cli@latest mcp`
*   **Environment variables:**
    *   `THENTEST_URL`: `http://localhost:3000`
    *   `THENTEST_TOKEN`: `<your-api-key>`

---

## Available MCP Tools

| Tool Name | Parameters | Description |
|---|---|---|
| `create_invariant` | `title`, `statement`, `severity`, `assertion`, `failureIndicator`, `referenceUrl`, `precondition?`, `verificationHint?`, `labels?` | Create a new invariant (starts as `pending`) |
| `list_invariants` | `status?`, `severity?`, `lastResult?`, `labels?`, `q?`, `limit?`, `offset?` | Search and list invariants |
| `get_invariant` | `id` | Retrieve a single invariant |
| `update_invariant` | `id`, `title?`, `statement?`, `severity?`, `assertion?`, `failureIndicator?`, `precondition?`, `verificationHint?`, `labels?` | Update invariant fields (not the status; `labels` replaces all existing labels) |
| `create_protocol_entry` | `invariantId`, `result`, `summary?`, `agent?`, `sessionId?`, `release?`, `context?`, `labels?`, `attachments?` | Report a verification result (`passed`, `failed`, `not-testable`; `summary` is required for the last two) |
| `list_protocol_entries` | `invariantId?`, `result?`, `sessionId?`, `limit?`, `offset?` | Search and list reported results |
| `get_protocol_entry` | `id` | Retrieve a single protocol entry |

## Available MCP Prompts

The server also provides ready-made instructions as MCP prompts (see [Prompt Templates](prompting.md)):
`draft_invariants`, `migrate_testcases`, `reporting_instructions`, `analyze_failures`,
`explain_invariant`.

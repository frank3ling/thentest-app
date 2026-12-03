# Connecting AI Assistants via MCP

ThenTest serves the Model Context Protocol (MCP) at `/mcp` (Streamable HTTP). Create an **API key**
under **Settings → API keys**; agents send it as a Bearer token. Everything created with an API key
is marked as AI-generated. API keys cannot change an invariant's status — that stays with people in
the UI.

## Client setup

**Claude Code:**

```bash
claude mcp add --transport http thentest http://localhost:3000/mcp \
  --header "Authorization: Bearer <your-api-key>"
```

**Clients with an `mcp.json`** (e.g. `.cursor/mcp.json`):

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

## Tools

`create_invariant`, `list_invariants`, `get_invariant`, `update_invariant` (fields only, not the
status), `create_protocol_entry` (`passed`, `failed`, `not-testable`; `summary` is required for the
last two), `list_protocol_entries`, `get_protocol_entry`. Your client shows the parameters.

## Prompts

The instance also serves these instructions as MCP prompts and via `GET /api/v1/prompts/<name>`
(authenticated, returns `{ name, content }`):

| Prompt | Purpose | Source |
|---|---|---|
| `draft_invariants` | Derive invariants from a user story or requirements | [STORY_REVIEW.md](../prompts/STORY_REVIEW.md) |
| `migrate_testcases` | Extract invariants from existing test cases | [MIGRATION.md](../prompts/MIGRATION.md) |
| `reporting_instructions` | Structure the summary of `failed` and `not-testable` results; what an exploratory session reports | [PROTOCOL_REPORTING.md](../prompts/PROTOCOL_REPORTING.md) |
| `analyze_failures` | Narrow down the cause of a failed invariant | [FAILURE_ANALYSIS.md](../prompts/FAILURE_ANALYSIS.md) |
| `explain_invariant` | Explain an invariant to non-developers | [INVARIANT_EXPLANATION.md](../prompts/INVARIANT_EXPLANATION.md) |

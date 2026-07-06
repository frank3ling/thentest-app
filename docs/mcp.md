# Model Context Protocol (MCP) Setup Guide

This guide describes how to connect your AI coding assistants to the ThenTest native MCP server, enabling them to read invariants, log test results, and manage your test suite autonomously.

## Connection Methods

### 1. Stdio Bridge (Recommended)
Since many desktop editor clients do not support custom HTTP headers (such as Bearer tokens) in their graphical connection settings, we provide a Stdio-to-HTTP bridge command in the `@thentest/cli`.

1. Generate a **System Token** in the ThenTest UI (Settings → API tokens).
2. Configure your editor client with the following command:

*   **Command:** `npx -y @thentest/cli@latest mcp`
*   **Environment Variables:**
    *   `THENTEST_URL`: `http://localhost:3000`
    *   `THENTEST_TOKEN`: `<your-system-token>`

### 2. Direct HTTP/SSE
For remote environments or editors that natively support custom HTTP headers on MCP remote SSE connections, connect directly:

*   **Endpoint URL:** `http://localhost:3000/mcp`
*   **HTTP Headers:**
    *   `Authorization`: `Bearer <your-system-token>`

---

## Available MCP Tools

Once connected, the AI agent has access to the following tools:

| Tool Name | Parameters | Description |
|---|---|---|
| `create_invariant` | `title`, `statement`, `severity`, `assertion`, `failureIndicator`, `referenceUrl`, `precondition?`, `verificationHint?`, `labels?` | Create a new pending invariant |
| `list_invariants` | `status?`, `severity?`, `lastResult?`, `labels?`, `q?`, `limit?`, `offset?` | Search and list invariants |
| `get_invariant` | `id` | Retrieve details of a single invariant |
| `update_invariant` | `id`, `title?`, `statement?`, `severity?`, `assertion?`, `failureIndicator?`, `referenceUrl?`, `precondition?`, `verificationHint?`, `labels?` | Update invariant fields |
| `create_protocol_entry` | `invariantId`, `result`, `summary?`, `labels?`, `attachments?` | Log a test verification result |
| `list_protocol_entries` | `invariantId?`, `result?`, `sessionId?`, `limit?`, `offset?` | Search and list reported runs |
| `get_protocol_entry` | `id` | Retrieve details of a single test run |

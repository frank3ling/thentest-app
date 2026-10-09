# Model Context Protocol (MCP) Anbindungsleitfaden

Dieser Leitfaden beschreibt, wie Sie Ihre KI-Coding-Assistenten über das Model Context Protocol mit
ThenTest verbinden, damit sie Invarianten nachschlagen, neue entwerfen und Prüfergebnisse melden
können.

Legen Sie zuerst in der ThenTest-Oberfläche unter **Settings → API keys** einen **API key** an.
Agenten authentifizieren sich damit als Bearer-Token. Alles, was mit einem API key angelegt wird, ist
als KI-erzeugt markiert, und API keys können den Status einer Invariante nicht ändern — Freigeben,
Deaktivieren und Archivieren bleiben beim Menschen in der Oberfläche.

## Verbindungsmethoden

### 1. Direkt über HTTP (empfohlen)

Jede ThenTest-Instanz stellt MCP über **Streamable HTTP** unter `/mcp` bereit. Es muss nichts
installiert werden.

*   **Endpunkt-URL:** `http://localhost:3000/mcp`
*   **HTTP-Header:** `Authorization: Bearer <ihr-api-key>`

**Claude Code:**

```bash
claude mcp add --transport http thentest http://localhost:3000/mcp \
  --header "Authorization: Bearer <ihr-api-key>"
```

**Cursor und andere Clients mit einer `mcp.json`** (z.B. `.cursor/mcp.json` im Projekt):

```json
{
  "mcpServers": {
    "thentest": {
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer <ihr-api-key>" }
    }
  }
}
```

### 2. Lokaler stdio-Server (über die CLI)

Für Clients, die nur befehlsbasierte (stdio) MCP-Server unterstützen, enthält die
`@thentest/cli` einen lokalen stdio-Server. Er
reicht jede MCP-Nachricht unverändert an den `/mcp`-Endpunkt Ihrer Instanz weiter; Tools und Prompts
sind dadurch immer genau die der Instanz.

*   **Befehl:** `npx -y @thentest/cli@latest mcp`
*   **Umgebungsvariablen:**
    *   `THENTEST_URL`: `http://localhost:3000`
    *   `THENTEST_TOKEN`: `<ihr-api-key>`

---

## Verfügbare MCP-Tools

| Tool-Name | Parameter | Beschreibung |
|---|---|---|
| `create_invariant` | `title`, `statement`, `severity`, `assertion`, `failureIndicator`, `referenceUrl`, `precondition?`, `verificationHint?`, `labels?` | Neue Invariante anlegen (startet als `pending`) |
| `list_invariants` | `status?`, `severity?`, `lastResult?`, `labels?`, `q?`, `limit?`, `offset?` | Invarianten suchen und auflisten |
| `get_invariant` | `id` | Einzelne Invariante abrufen |
| `update_invariant` | `id`, `title?`, `statement?`, `severity?`, `assertion?`, `failureIndicator?`, `precondition?`, `verificationHint?`, `labels?` | Felder einer Invariante ändern (nicht den Status; `labels` ersetzt alle bestehenden Labels) |
| `create_protocol_entry` | `invariantId`, `result`, `summary?`, `agent?`, `sessionId?`, `release?`, `context?`, `labels?`, `attachments?` | Prüfergebnis melden (`passed`, `failed`, `not-testable`; `summary` ist bei den letzten beiden Pflicht) |
| `list_protocol_entries` | `invariantId?`, `result?`, `sessionId?`, `limit?`, `offset?` | Gemeldete Ergebnisse suchen und auflisten |
| `get_protocol_entry` | `id` | Einzelnen Protokolleintrag abrufen |

## Verfügbare MCP-Prompts

Der Server stellt außerdem fertige Anleitungen als MCP-Prompts bereit (siehe
[Prompt-Vorlagen](prompting.de.md)): `draft_invariants`, `migrate_testcases`,
`reporting_instructions`, `analyze_failures`, `explain_invariant`.

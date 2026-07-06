# Model Context Protocol (MCP) Anbindungsleitfaden

Dieser Leitfaden beschreibt, wie Sie Ihre KI-Coding-Assistenten mit dem nativen MCP-Server von ThenTest verbinden. Dadurch können KI-Agenten Invarianten auslesen, Protokolleinträge protokollieren und Testläufe eigenständig verwalten.

## Verbindungsmethoden

### 1. Stdio-Bridge (Empfohlen)
Da viele Desktop-Editoren in ihren grafischen MCP-Einstellungen keine benutzerdefinierten HTTP-Header (wie Bearer-Tokens) unterstützen, bietet `@thentest/cli` einen Bridge-Befehl an, der Stdio-Nachrichten an die HTTP/SSE-Schnittstelle weiterleitet.

1. Erstellen Sie ein **System-Token** in der ThenTest-UI (Einstellungen → API-Tokens).
2. Konfigurieren Sie Ihren Editor-Client mit folgendem Befehl:

*   **Befehl:** `npx -y @thentest/cli@latest mcp`
*   **Umgebungsvariablen:**
    *   `THENTEST_URL`: `http://localhost:3000`
    *   `THENTEST_TOKEN`: `<ihr-system-token>`

### 2. Direkte HTTP/SSE-Verbindung
Für Remote-Umgebungen oder Editoren, die benutzerdefinierte HTTP-Header bei MCP-SSE-Verbindungen nativ unterstützen, verbinden Sie sich direkt:

*   **Endpunkt-URL:** `http://localhost:3000/mcp`
*   **HTTP-Header:**
    *   `Authorization`: `Bearer <ihr-system-token>`

---

## Verfügbare MCP-Tools

Nach erfolgreicher Verbindung hat Ihr KI-Agent Zugriff auf folgende Tools:

| Tool-Name | Parameter | Beschreibung |
|---|---|---|
| `create_invariant` | `title`, `statement`, `severity`, `assertion`, `failureIndicator`, `referenceUrl`, `precondition?`, `verificationHint?`, `labels?` | Erstellt eine neue ausstehende Invariante (pending) |
| `list_invariants` | `status?`, `severity?`, `lastResult?`, `labels?`, `q?`, `limit?`, `offset?` | Sucht und listet Invarianten auf |
| `get_invariant` | `id` | Ruft Details zu einer einzelnen Invariante ab |
| `update_invariant` | `id`, `title?`, `statement?`, `severity?`, `assertion?`, `failureIndicator?`, `referenceUrl?`, `precondition?`, `verificationHint?`, `labels?` | Aktualisiert Felder einer Invariante |
| `create_protocol_entry` | `invariantId`, `result`, `summary?`, `labels?`, `attachments?` | Protokolliert ein Testergebnis (Passed, Failed, Blocked) |
| `list_protocol_entries` | `invariantId?`, `result?`, `sessionId?`, `limit?`, `offset?` | Sucht und listet gemeldete Testläufe auf |
| `get_protocol_entry` | `id` | Ruft Details zu einem einzelnen Testlauf ab |

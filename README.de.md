# ThenTest — Invariantenbasiertes Testmanagement für KI-Coding-Assistenten & CI/CD

> 🇺🇸 [English Version (README.md)](README.md)

**ThenTest** ist ein leichtgewichtiges, selbst-gehostetes (On-Premises) Testmanagement-System, das von Grund auf für **KI-Coding-Assistenten** (wie Cursor, Copilot oder eigene MCP-Workflows) und moderne CI/CD-Pipelines entwickelt wurde.

Anstatt fragile, schrittweise Testskripte zu schreiben und zu warten, konzentriert sich ThenTest vollständig auf **Invarianten** — also Aussagen über Ihr System, die unabhängig vom Benutzerpfad oder der Ausführungsstrategie immer wahr sein müssen.

---

## Das Paradigma: Invarianten vs. Testfälle

Klassisches Testing beschreibt **wie** getestet wird (Given → When → Then). Dieser prozedurale Ansatz schränkt KI-Tools ein: Wenn Sie einen Coding-Assistenten zwingen, einem starren Skript zu folgen, nutzen Sie ihn als teuren Makro-Recorder statt als klugen Helfer.

ThenTest schneidet den Pfad ab. Uns interessiert nur das **was** — die Invariante selbst.

Beispiel: Statt zu beschreiben, wie man zur Nutzertabelle navigiert, einen Button anklickt und die Liste überprüft, deklarieren Sie:
> **Invariante:** Ein neu angelegter Nutzer muss immer in der Nutzerliste sichtbar sein.

Ihr KI-Assistent oder Ihre Pipeline entscheidet selbst über die beste Verifikationsstrategie (via UI, API oder Datenbank) und meldet das Ergebnis an ThenTest. Ändert sich das Layout Ihres Frontends, passt sich die Prüfung an, während die Invariante stabil bleibt.

---

## Hauptfunktionen für KI-gestütztes Testen

- **Entkoppelte Verifikation**: Definieren Sie die Wahrheit einmal und prüfen Sie sie mit KI-Assistenten, automatisierten Playwright/Vitest-Pipelines oder manuellen Stichproben. Sie können die Strategie wechseln, ohne die Invariante anzupassen.
- **Verlauf & Logs**: Verfolgen Sie Testläufe über die Zeit. Erkennen Sie auf einen Blick, welche Invarianten fehlschlagen, ohne sich durch unübersichtliche CI/CD-Terminal-Logs wühlen zu müssen.
- **Agent-First**: Entwickelt für die maschinelle Nutzung. Out-of-the-box API-Support und ein nativer Model Context Protocol (MCP) Server binden ThenTest direkt in Ihre LLM-Entwicklungsumgebung ein.
- **Zero-Data-Leak On-Prem**: Lokal in Sekunden einsatzbereit. Alle Daten verbleiben auf Ihrer eigenen Infrastruktur in einer SQLite-Datenbank (oder optional mit PostgreSQL). Keine Auftragsverarbeitungsverträge (AVV) mit Drittanbietern erforderlich.

---

## Quickstart

### 1. ThenTest starten
Starten Sie den ThenTest-Server lokal via Docker:

```bash
docker run -d \
  -p 3000:3000 \
  -v $(pwd)/data:/app/data \
  thentest/app
```

Rufen Sie nach dem Start `http://localhost:3000` auf, um das Dashboard zu öffnen und Ihre API-Tokens zu generieren.

### 2. KI-Assistenten arbeitsbereit machen
Verbinden Sie Ihre Coding-Assistenten über das Model Context Protocol mit ThenTest:
*   👉 **[MCP-Anbindungsleitfaden (engl.)](docs/mcp.md)** / **[de](docs/mcp.de.md)** — Anleitung zur Verbindung von KI-Assistenten via Stdio-Bridge oder direkt über HTTP/SSE.
*   👉 **[KI-Prompt-Vorlagen (engl.)](docs/prompting.md)** / **[de](docs/prompting.de.md)** — Hinweise zur Nutzung von KI-Prompts zum Entwerfen von Invarianten, Melden von Ergebnissen und zur Fehlerdiagnose.

### 3. Testergebnisse über die CLI melden
Um Testergebnisse aus Ihren lokalen Skripten, Testreihen (Vitest, Playwright) oder CI/CD-Pipelines zu melden, nutzen Sie die offizielle `@thentest/cli`:
*   👉 **[CLI-Handbuch](../cli/README.md)** — Anleitung zur Installation und Nutzung der CLI (z.B. `thentest report` oder `thentest invariants list`).

Für benutzerdefinierte HTTP-Integrationen verweisen wir direkt auf die OpenAPI-Spezifikation unter `http://localhost:3000/api/v1/openapi.json` oder im Repository unter [openapi.json](openapi.json).

---

## Lizenz & Fair Source

ThenTest steht unter der [Fair Source License (FSL)](LICENSE). Das Core-Tool ist dauerhaft kostenfrei und für Einzelpersonen sowie Teams unbegrenzt nutzbar.

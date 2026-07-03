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
- **Zero-Data-Leak On-Prem**: Lokal in Sekunden einsatzbereit. Alle Daten verbleiben auf Ihrer eigenen Infrastruktur in einer SQLite-Datenbank (oder optional mit PostgreSQL-Backend). Kein AVV-Overhead notwendig.

---

## Quickstart: ThenTest mit Docker ausführen

Starten Sie ThenTest lokal mit einem einzigen Docker-Befehl:

```bash
docker run -d \
  -p 3000:3000 \
  -v $(pwd)/data:/app/data \
  thentest/app
```

Rufen Sie nach dem Start `http://localhost:3000` auf, um auf das Dashboard zuzugreifen und API-Token zu generieren.

### Testergebnis melden

Sie können Testergebnisse aus jedem Skript oder jeder Pipeline mit einem einfachen JSON-Payload protokollieren:

```bash
curl -X POST http://localhost:3000/api/v1/protocol \
  -H "Authorization: Bearer <ihr-api-token>" \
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

Sollte ein Test fehlschlagen, übergeben Sie im Feld `summary` einen Markdown-Text mit Stack-Traces oder Fehlerkontext, um den Fehler direkt in der ThenTest-UI analysieren zu können.

---

## Workflow & KI-Prompts für Coding-Assistenten

ThenTest fügt sich nahtlos in automatisierte und KI-gestützte QA-Workflows ein. Der typische Zyklus sieht wie folgt aus:

1. **Invarianten entwerfen**: Nutzen Sie bei der Feature-Planung oder beim Review von Anforderungen den **[Story-Review & Invariant-Drafting Prompt](prompts/STORY_REVIEW.md)**, um Invarianten direkt im passenden JSON-Format zu generieren.
2. **Schnittstellen integrieren**: Binden Sie eigene Tools oder Testrunner über Standard-HTTP-Anfragen an. Bei laufendem Server kann das OpenAPI-Schema unter `http://localhost:3000/api/v1/openapi.json` abgerufen werden. Statisch lassen sich die API-Endpunkte direkt im Code unter [registry.ts](code/api/src/openapi/registry.ts) einsehen.
3. **Verifizieren & Protokollieren**: In automatisierten CI/CD-Pipelines (wie Playwright oder Vitest) melden Sie Ergebnisse direkt an den API-Endpunkt. Für interaktive manuelle oder KI-gestützte Tests in Coding-Assistenten nutzen Sie den **[Protocol-Reporting Prompt](prompts/PROTOCOL_REPORTING.md)**, um strukturierte Markdown-Zusammenfassungen zu erstellen.
4. **Fehler diagnostizieren**: Wenn eine Invariante verletzt wird, hilft der **[Fehlerdiagnose-Prompt](prompts/FAILURE_ANALYSIS.md)** einem KI-Assistenten, die Regression einzugrenzen, Server- oder DB-Zustände zu prüfen und einen Fix vorzuschlagen.
5. **Erklären & Abstimmen**: Nutzen Sie den **[Invariant-Explanation Prompt](prompts/INVARIANT_EXPLANATION.md)**, um technische Details einer Invariante für Team-Diskussionen oder Produktmanager verständlich aufzubereiten.

*Hinweis: Wenn Sie bestehende Testreihen migrieren möchten, hilft Ihnen der **[Migrations-Prompt](prompts/MIGRATION.md)**, Geschäftsregeln aus alten Testdateien zu extrahieren.*

---

## Lizenz & Fair Source

ThenTest steht unter der [Fair Source License (FSL)](LICENSE). Das Core-Tool ist dauerhaft kostenfrei und für Einzelpersonen sowie Teams unbegrenzt nutzbar.

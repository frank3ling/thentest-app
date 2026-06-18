# Architecture

## Context

Das System hat drei Akteur-Typen:

| Akteur | Kanal | Rolle |
|---|---|---|
| **Mensch** | UI (Browser) | Reviewer, Aktivierer, Notfall-Editor |
| **Agent** | MCP | Ersteller von Invarianten + Protokolleinträgen |
| **Pipeline** | REST API / CLI | Automatisierter Reporter (CI/CD) |

## Container

```
┌──────────────┐            ┌─────────────────────────────┐
│   Browser    │───────────▶│         App-Container       │
└──────────────┘            │  ┌───────┐  ┌───────────┐  │
                            │  │ Hono  │  │  SQLite   │  │
┌──────────────┐            │  │ REST  │──│  (Datei)  │  │
│ Agenten/CLI  │───────────▶│  │ MCP   │  └───────────┘  │
└──────────────┘            │  │ Static│                  │
                            │  └───────┘                  │
                            └─────────────────────────────┘
                                      :3000
```

| Komponente | Technologie | Details |
|---|---|---|
| Server | Hono (Node.js), MCP SDK | REST + MCP + Static Serving |
| Frontend | Svelte 5, Vite | Gebautes SPA, served von Hono |
| Datenbank | SQLite via better-sqlite3 | Datei: `data/invariants.db` |
| ORM | Drizzle ORM | Typsicheres Schema, WAL-Mode |

Deployment: Ein Container (multi-stage Docker Build), SQLite-Volume für Persistenz.

## Datenmodell

Das System verwaltet genau zwei Entitäten:

| Entität | Datei | Beziehung |
|---|---|---|
| **Invariante** | `spec/entities/invariant.md` | 1 ←── n Protokoll-Eintrag, 1 ←── n Label |
| **Protokoll-Eintrag** | `spec/entities/protocol.md` | n ──→ 1 Invariante |
| **Label** | (EAV-Tabelle `invariant_labels`) | n ──→ 1 Invariante |

Vollständige Definitionen (Felder, State Machine, Markdown-Format) in den Entity-Dateien.

## Status-Machine (Invariante)

```
        ┌─────────────────────────────────┐
        │                                 ▼
    pending ──────▶ aktiv ──────▶ archiviert
        │             │                 ▲
        │             ▼                 │
        │          inaktiv ─────────────┘
        │             ▲
        │             │
        └─────────────┘ (nicht direkt)
```

Alle Übergänge erfordern menschlichen Review (HITL). Agenten dürfen nur `archivieren`.
Details: `spec/entities/invariant.md`

## Grundprinzipien

- **Append-only Protokoll** — Einträge werden nie editiert und nie gelöscht
- **HITL bei Statusübergängen** — kein Agent aktiviert oder deaktiviert Invarianten (außer Archivierung)
- **Denormalisierung** — `lastResult`/`lastTestedAt`/`lastSuccessAt` auf der Invariante für schnelle Abfragen
- **Kein Run-Objekt** — Gruppierung nur über `sessionId` (vom Agent gesetzt)
- **Labels (Key-Value)** — strukturierte Kategorisierung (z.B. aspect, team, environment) in EAV-Tabelle, indiziert und filterbar

## API-Konventionen

- Alle Responses sind JSON (`Content-Type: application/json`)
- Datumsfelder werden als ISO-8601-String übertragen (UTC)
- Interne DB-Felder (`_id`) werden in keiner Response exponiert
- MCP-Transport: Streamable HTTP auf `POST /mcp` (via `@modelcontextprotocol/sdk`)
- OpenAPI-Spec wird aus Code generiert (Hono + Zod-OpenAPI), nicht manuell gepflegt

## Entscheidungen

| Datum | Entscheidung | Begründung |
|---|---|---|
| 2026-06 | Zwei Entitäten (Invariante + Protokoll) | Definition ≠ Verifikation, klare Trennung |
| 2026-06 | Status-Machine mit HITL-Gate | Kein Automatismus ohne menschlichen Review |
| 2026-06 | Kein Run-Objekt | Protokolleinträge sind unabhängig, Gruppierung via sessionId reicht |
| 2026-06 | Denormalisierung statt JOINs | Performance bei Listenansichten, vermeidet N+1-Queries |
| 2026-06 | Scope als freier String | Einfachste Mandantentrennung, reicht für v1 |
| 2026-06 | Zwei Qualitätsebenen (Tests ≠ Invarianten) | Siehe unten |

## Qualitätssicherung: Zwei Welten

> Unit Tests sind Entwickler-Werkzeug. Invarianten sind Qualitäts-Werkzeug.

| Dimension | Unit/Integration Tests | Invarianten + LLM-Agent |
|---|---|---|
| Perspektive | Whitebox (kennt den Code) | Blackbox (kennt nur API + Spec) |
| Feedback | Millisekunden, bei jedem Build | Minuten, continuous/on-demand |
| Urteil | Deterministisch: `assert(x === y)` | Interpretativ: "entspricht das der Anforderung?" |
| Stabilität | Bricht bei Refactoring | Überlebt Rewrites |
| Ziel | "Mein Code tut was ich denke" | "Mein System hält seine Versprechen" |
| Coverage | 80% Lines/Branches sinnvoll | Nicht anwendbar (kein Code-Coverage) |
| Autor | Entwickler | QA-Lead, Product Owner, Agent |

### Abgrenzungsregel

```
Deterministisch + Build-time + Whitebox  →  Unit Test (Vitest)
Urteilsbasiert + Continuous + Blackbox   →  Invariante (LLM-Agent via MCP)
```

Unit Tests schützen den **Entwickler** vor Regressionen.  
Invarianten schützen den **Kunden** vor Qualitätsverlust.

Beide koexistieren. Kein Entweder-Oder.

### Dritte Dimension: DAST (Dynamic Application Security Testing)

OWASP ZAP scannt die laufende App gegen die OpenAPI-Spec (`/api/v1/openapi.json`). Es findet Klassen von Schwachstellen die weder Unit Tests noch Invarianten abdecken:

- Injection (SQL, NoSQL, Command)
- Broken Authentication (fehlende Rate-Limits, Token-Leaks)
- Security Misconfiguration (fehlende Header, CORS)
- Information Disclosure (Stack Traces, Versionsnummern)

ZAP ist kein Gate (false positives), aber jedes Finding wird in `code/api/FINDINGS.md` dokumentiert und bewertet.

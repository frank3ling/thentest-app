# ThenTest — Invariantenbasiertes Testmanagement für KI-Coding-Assistenten & CI/CD

> 🇺🇸 [English Version (README.md)](README.md)

**ThenTest** ist ein selbst gehostetes Verzeichnis für **Invarianten** — Aussagen über Ihr System,
die immer wahr sein müssen — und ein Protokoll jeder Prüfung dagegen. ThenTest führt selbst keine
Tests aus: Ihre KI-Coding-Assistenten, CI-Pipelines oder Tester prüfen die Invarianten auf beliebigem
Weg und melden das Ergebnis. ThenTest hält fest, was gelten muss, wer es wann geprüft hat und mit
welchem Ergebnis.

---

## Warum Invarianten

Der Name sagt es: In **Given → When → Then** kommt es auf das *Then* an — das Ergebnis, das gelten
muss. ThenTest behält das *Then* und überlässt *Given* und *When* dem, der prüft.

Schrittweise Testfälle beschreiben, **wie** getestet wird: diese Seite öffnen, jenen Button klicken,
diese Liste erwarten. Sie brechen bei jeder UI-Änderung und machen einen KI-Assistenten zum teuren
Makro-Recorder. Eine Invariante beschreibt nur, **was** gelten muss:

> **Invariante:** Ein neu angelegter Nutzer muss immer in der Nutzerliste sichtbar sein.

Wie das geprüft wird — über die UI, die API oder die Datenbank — entscheidet, wer prüft, und es darf
sich ändern, ohne die Invariante anzufassen. Unit-Tests schützen weiterhin Entwickler vor Regressionen
im eigenen Code; Invarianten schützen Ihre Nutzer vor einem System, das still aufhört, seine
Versprechen zu halten, und sie überstehen Umbauten. Beides existiert nebeneinander.

---

## So funktioniert's

1. **Entwerfen** — ein Agent (über MCP oder die CLI) oder ein Mensch schlägt Invarianten vor, zum
   Beispiel aus einer User Story oder einer bestehenden Testsuite. Neue Invarianten starten als
   `pending`.
2. **Freigeben** — ein Mensch gibt sie in der Web-Oberfläche frei. Agenten können Invarianten weder
   aktivieren noch deaktivieren oder archivieren; diese Entscheidung bleibt beim Menschen.
3. **Prüfen** — Agenten, CI-Jobs oder Tester prüfen die aktiven Invarianten und melden `passed`,
   `failed` oder `not-testable`, mit einer strukturierten Zusammenfassung für alles, was nicht grün ist.
4. **Verfolgen** — das Dashboard zeigt, welche Versprechen gerade gehalten werden und welche
   verletzt sind, gestützt auf einen unveränderlichen Verlauf aller Ergebnisse.

---

## Funktionen

- **Für Agenten gebaut**: integrierter Model-Context-Protocol-Server (MCP), eine CLI und eine REST-API
  mit OpenAPI-Vertrag — Agenten arbeiten direkt aus Ihrer Entwicklungsumgebung oder Pipeline mit
  ThenTest.
- **Mensch entscheidet**: Agenten entwerfen und melden; nur Menschen geben frei, deaktivieren oder
  archivieren. Alles, was ein Agent anlegt, ist als KI-erzeugt markiert.
- **Entkoppelte Verifikation**: Wahrheit einmal definieren und mit KI-Assistenten, Playwright- oder
  Vitest-Suiten oder manuellen Stichproben prüfen — Strategie wechseln, ohne die Invariante zu ändern.
- **Unveränderlicher Verlauf**: Prüfergebnisse lassen sich weder ändern noch löschen, Invarianten
  werden archiviert statt gelöscht.
- **Selbst gehostet, keine Daten verlassen Ihre Infrastruktur**: ein Container, eine eingebettete
  SQLite-Datei, keine Telemetrie, keine Auftragsverarbeitungsverträge (AVV) mit Drittanbietern nötig.

---

## Quickstart

### 1. ThenTest starten
Starten Sie den ThenTest-Server lokal via Docker:

```bash
docker run -d \
  --name thentest-app \
  -p 3000:3000 \
  -v thentest-data:/app/data \
  -e JWT_SECRET="$(openssl rand -hex 32)" \
  -e ADMIN_EMAIL=admin@example.com \
  ghcr.io/frank3ling/thentest-app
```

`JWT_SECRET` ist Pflicht (mindestens 32 Zeichen) — ohne beendet sich der Container beim Start.
Die Daten liegen im Docker-Volume `thentest-data` und bleiben bei Container-Updates erhalten.

### 2. Admin-Konto anlegen
Beim ersten Start schreibt ThenTest eine einmalige Einladung (48 Stunden gültig) für das
`ADMIN_EMAIL`-Konto in die Container-Logs:

```bash
docker logs thentest-app
```

Öffnen Sie den Pfad aus der Zeile `Open in browser:` im Kasten `INITIAL ADMIN INVITE` auf Ihrer
Instanz, z.B. `http://localhost:3000/invite/<token>`, und setzen Sie das Admin-Passwort. Danach unter
`http://localhost:3000` anmelden und unter **Settings → API keys** API-Schlüssel erzeugen.

Lieber mit Docker Compose? Repository klonen, dann:

```bash
JWT_SECRET="$(openssl rand -hex 32)" ADMIN_EMAIL=admin@example.com docker compose up -d
```

### 3. KI-Assistenten arbeitsbereit machen
Verbinden Sie Ihre Coding-Assistenten über das Model Context Protocol mit ThenTest:
*   👉 **[MCP-Anbindungsleitfaden (engl.)](docs/mcp.md)** / **[de](docs/mcp.de.md)** — KI-Assistenten über den Streamable-HTTP-Endpunkt der Instanz oder den lokalen stdio-Server der CLI anbinden.
*   👉 **[KI-Prompt-Vorlagen (engl.)](docs/prompting.md)** / **[de](docs/prompting.de.md)** — Hinweise zur Nutzung von KI-Prompts zum Entwerfen von Invarianten, Melden von Ergebnissen und zur Fehlerdiagnose.

### 4. Testergebnisse über die CLI melden
Um Testergebnisse aus Ihren lokalen Skripten, Testreihen (Vitest, Playwright) oder CI/CD-Pipelines zu melden, nutzen Sie die offizielle `@thentest/cli`:
*   👉 **CLI-Handbuch (engl.)** — Installation und Nutzung der CLI (z.B. `thentest report` oder `thentest invariants list`).

Für benutzerdefinierte HTTP-Integrationen verweisen wir direkt auf die OpenAPI-Spezifikation unter `http://localhost:3000/api/v1/openapi.json` oder im Repository unter [openapi.json](openapi.json).

---

## Konfiguration

Alle Einstellungen sind Umgebungsvariablen des Containers.

| Variable | Standard | Zweck |
|---|---|---|
| `JWT_SECRET` | — (Pflicht) | Signiert die Session-Cookies. Mindestens 32 Zeichen; ohne startet der Server nicht. |
| `ADMIN_EMAIL` | `setup@thentest.local` | Konto, das beim ersten Start die einmalige Admin-Einladung erhält. |
| `DATABASE_PATH` | `/app/data/invariants.db` | SQLite-Datei (im Volume `thentest-data`). |
| `API_PORT` | `3000` | HTTP-Port im Container. |
| `CORS_ORIGIN` | — | Kommagetrennte Liste zusätzlicher Browser-Origins, die die API aufrufen dürfen. `*` wird abgelehnt. |
| `TRUST_PROXY` | `false` | Hinter einem Reverse Proxy auf `true` setzen, damit Client-IPs aus `X-Forwarded-For` gelesen werden. |
| `ROLES_ENABLED` | `false` | `true`: später eingeladene Nutzer werden normale Nutzer ohne Zugriff auf Nutzer- und API-key-Verwaltung (der erste Admin bleibt Admin). Rollen lassen sich danach nicht ändern. |
| `ADMIN_RESET` | `false` | Admin-Wiederherstellung, siehe unten. |

### Datensicherung

Alle Daten liegen in einer SQLite-Datei im Volume `thentest-data`. Sichern lässt sie sich, indem man
das Volume bei gestopptem Container kopiert, oder im laufenden Betrieb über
einen Wegwerf-Container, der das Volume mitnutzt (das App-Image enthält kein `sqlite3`-CLI):

```bash
docker run --rm --volumes-from thentest-app alpine \
  sh -c "apk add --no-cache sqlite >/dev/null && sqlite3 /app/data/invariants.db '.backup /app/data/backup.db'"
```

### Fehlerbehebung

- **Die Admin-Einladung ist abgelaufen (48 h)**: Container neu starten (`docker restart thentest-app`).
  Solange kein Nutzer existiert, gibt jeder Start eine neue Einladung aus.
- **Kein Zugang mehr zum Admin-Konto**: einmal mit `ADMIN_RESET=true` starten. Das entfernt das
  Admin-Konto (frühere Aktionen bleiben im Verlauf, einem gelöschten Nutzer zugeordnet) und gibt eine
  neue Einladung für `ADMIN_EMAIL` aus. Die Variable danach wieder entfernen.
- **Docker Compose**: Compose baut das Image aus diesem Repository und benennt das Volume
  `<projekt>_thentest-data`; es teilt also keine Daten mit einem per `docker run` gestarteten Container.

---

## Mitwirken

Issues sind willkommen, Pull Requests nehmen wir nicht an — siehe [CONTRIBUTING.md](CONTRIBUTING.md) (engl.).
Sicherheitslücken bitte vertraulich melden, wie in [SECURITY.md](SECURITY.md) beschrieben.

---

## Lizenz & Fair Source

ThenTest steht unter der [Functional Source License, FSL-1.1-Apache-2.0](LICENSE) — einer Fair-Source-Lizenz, die zwei Jahre nach jedem Release automatisch zu Apache 2.0 wird. Das Core-Tool ist dauerhaft kostenfrei und für Einzelpersonen sowie Teams unbegrenzt nutzbar.

### Pro (geplant)

Eine kostenpflichtige Stufe für Teams mit Compliance-Anforderungen (SSO, Audit-Log, signierte Exporte) ist geplant, aber nicht verfügbar. Dieses Repository enthält die vollständige freie Version — ohne Feature-Sperren, ohne Limits. Interesse an Pro? Sagen Sie es uns in den [GitHub Discussions](https://github.com/frank3ling/thentest-app/discussions).

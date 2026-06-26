# FINDINGS

Erkenntnisse und Spec-Lücken aus der Implementierung.

## Format

```
## F-API-NNN: <Titel>

**Kontext**: Was wurde gebraucht / ist aufgefallen.
**Entscheidung**: Was implementiert wurde.
**Spec-Lücke**: Welche Spec das hätte abdecken sollen.
**Resolved**: `<spec-datei>` → <sektion> (<datum>) | **Accepted**: <begründung> (<datum>) | —
```

Nummerierung: `F-API-NNN` — fortlaufend, keine Wiederverwendung.
Status: `Resolved` (in Spec überführt), `Accepted` (bewusst so gelassen), `—` (offen).

---

## F-API-001: Dev-Server nicht in stack.md spezifiziert

**Kontext**: Für Dev brauchen wir `tsx watch` (direktes TS-Ausführen ohne Build-Schritt).
**Entscheidung**: `tsx` als Dev-Dependency, `npm run dev` = `tsx watch src/index.ts`.
**Spec-Lücke**: `stack.md` erwähnt keinen Dev-Workflow (nur Build + Start).
**Resolved**: `spec/cross-cutting/stack.md` → Dev-Workflow-Tabelle (2026-06-10)

## F-API-002: Health-Endpoint nicht spezifiziert

**Kontext**: Jede API braucht einen Health-Check (`GET /api/v1/health`). Docker, Load Balancer und Monitoring erwarten das.
**Entscheidung**: Implementiert als `{ status: "ok", timestamp }`.
**Spec-Lücke**: Kein Feature/Spec definiert Health-Endpoints. Gehört vermutlich in cross-cutting.
**Resolved**: `spec/cross-cutting/stack.md` → API-Sektion (2026-06-10)

## F-API-003: Checks-Script als Single Entry Point

**Kontext**: `npm run check` führt tsc + eslint + prettier in einem Aufruf aus. Verhindert dass CI oder Agents Teile vergessen.
**Entscheidung**: `"check": "tsc --noEmit && eslint src/ && prettier --check \"src/**/*.ts\""`.
**Spec-Lücke**: Kein CI/Quality-Gate in stack.md definiert.
**Resolved**: `spec/cross-cutting/stack.md` → Dev-Workflow-Tabelle + `.github/instructions/api-quality-gate.instructions.md` (2026-06-10)

## F-API-004: npm audit false positives in Dev-Dependencies

**Kontext**: `drizzle-kit` hat transitive Dependency auf `esbuild <=0.24.2` (moderate Vuln). Betrifft nur Dev-Tooling, nicht Runtime.
**Entscheidung**: `--audit-level=high` filtert moderate raus. Akzeptables Risiko da nur lokal genutzt.
**Spec-Lücke**: Stack erwähnt nicht wie mit Dev-only Vulns umgegangen wird.
**Resolved**: `code/api/package.json` → Skript "check" mit `--audit-level=high` (2026-06-10)


## F-API-005: Auth-Context fehlt (createdBy/source hardcoded)

**Kontext**: `createdBy` ist aktuell `"system"`, `source` ist `"human"`. Muss aus Auth-Context kommen sobald Auth implementiert ist.
**Entscheidung**: TODOs im Code, Werte hardcoded für jetzt.
**Spec-Lücke**: Keine — Auth-Spec (REQ-AUTH-*) definiert das, wird als nächstes Feature gebaut.
**Resolved**: Auth-Middleware liefert Context. Siehe F-API-011. (2026-06-10)

## F-API-006: ID-Prefix hardcoded auf "MGMT"

**Kontext**: `generateId()` nutzt fixen Prefix "MGMT". Laut Spec soll der Prefix vom Feature abhängen (MGMT, PROT, AUTH, RET).
**Entscheidung**: System generiert IDs fortlaufend ohne Feature-Prefix. Das Prefix-Konzept aus der Spec stammt aus der Dokument-Welt (manuell vergebene IDs) und ergibt im System keinen Mehrwert.
**Spec-Lücke**: Spec-Nummerierung (`INV-<PREFIX>-<nnn>`) überdenken — ein simples `INV-<nnn>` oder UUID reicht.
**Accepted**: Prefix-Konzept bringt im System nichts. Spec anpassen, nicht Code. (2026-06-10)

## F-API-007: Observation-Pflicht bei verletzt/nicht-prüfbar nicht validiert

**Kontext**: Laut REQ-PROT-005 (Feldregeln in entity spec) MUSS bei `result: "verletzt"` oder `"nicht-prüfbar"` das Feld `notes` (= Beobachtung) ausgefüllt sein.
**Entscheidung**: Konditionale Validierung via `zod.refine()` — notes Pflicht wenn result ≠ "gehalten".
**Spec-Lücke**: Keine — steht in `spec/entities/protocol.md`, war nur noch nicht umgesetzt.
**Resolved**: `code/api/src/routes/protocol.ts` → createSchema (2026-06-10)

## F-API-008: MCP-Endpoint Pfad nicht in Spec

**Kontext**: MCP läuft auf `/mcp` (POST/GET/DELETE). Stack-Spec erwähnt MCP SDK aber nicht den konkreten Pfad.
**Entscheidung**: `/mcp` als Pfad — kurz, klar, kein Versionsprefix (MCP-Protokoll hat eigene Versioning).
**Spec-Lücke**: `stack.md` sollte den MCP-Endpoint-Pfad dokumentieren.
**Resolved**: `spec/cross-cutting/stack.md` → API-Sektion (2026-06-10)

## F-API-009: AI sollte keine Status-Transitions ausführen dürfen

**Kontext**: Ursprünglich `transition_invariant` auf "archiviert" begrenzt, weil Spec sagt "Mensch / Agent". Aber: Archivierung ist terminal und unumkehrbar — gerade hier ist HITL am wichtigsten. Kein Grund warum AI irgendeine Transition eigenständig ausführen darf.
**Entscheidung**: `transition_invariant` Tool entfernt. AI kann Felder editieren (CRUD), aber keine Statusänderungen. Alle Transitions sind Mensch-only über REST.
**Spec-Lücke**: State Machine in `spec/entities/invariant.md` Zeile "aktiv → archiviert: Mensch / Agent" anpassen → nur "Mensch".
**Resolved**: Tool entfernt aus `code/api/src/mcp.ts` (2026-06-10)

## F-API-010: MCP source immer "ai"

**Kontext**: Laut AGENTS.md: "Jede Erstellung durch AI MUSS source: 'ai' tragen". MCP setzt `source: "ai"` und `createdBy: "mcp-agent"` hardcoded.
**Entscheidung**: Korrekt so — MCP ist per Definition ein AI-Kanal. Wird sich mit Auth-Feature erweitern (`createdBy` aus Token statt hardcoded).
**Spec-Lücke**: Keine.
**Accepted**: Source-Marking korrekt implementiert. (2026-06-10)

## F-API-011: Auth-Feature implementiert — F-API-005 aufgelöst

**Kontext**: Auth-System mit Bootstrap, Invite-Redemption, Login/Logout, Session-Cookies (JWT HS256), System-Tokens (Bearer + SHA-256 Hash), Auth-Middleware implementiert.
**Entscheidung**: `createdBy` und `source` werden jetzt aus dem Auth-Context befüllt (userId für Sessions, `token:<id>` für System-Tokens). System-Tokens können keine Status-Transitions (REQ-AUTH-016).
**Spec-Lücke**: Keine — entspricht REQ-AUTH-001 bis 004, 006, 013-016.
**Resolved**: F-API-005 ist damit erledigt. (2026-06-10)

## F-API-012: Bootstrap setzt role "admin" über createdBy="system" Heuristik

**Kontext**: Initial-Admin-Invite wird von `createdBy: "system"` erstellt. Bei Einlösung → `role: "admin"`, `isInitialAdmin: true`. Alle anderen Invites → `role: "user"`.
**Entscheidung**: Einfache Heuristik reicht — es gibt genau einen Bootstrap-Invite, und nach Bootstrap existieren User → keine weiteren Bootstrap-Invites.
**Spec-Lücke**: Spec sagt nicht explizit wie Invite→Admin-Promotion passiert. Heuristik ist implizit aus REQ-AUTH-001.
**Accepted**: Pragmatisch und sicher. (2026-06-10)

## F-API-013: User-Verwaltung implementiert (REQ-AUTH-009–012)

**Kontext**: Lock/Unlock, Delete (DSGVO-Anonymisierung), Role-Change jetzt implementiert. Guards: Initial-Admin kann nicht gelöscht/gesperrt/degradiert werden, letzter Admin kann nicht degradiert werden, eigener Account kann nicht gesperrt werden.
**Entscheidung**: Rate-Limiting (REQ-AUTH-005) bewusst weggelassen — on-prem overengineered. Die manuelle Sperre über Admin reicht.
**Spec-Lücke**: Keine.
**Resolved**: `src/routes/admin.ts` (2026-06-10)

## F-API-014: Passwort-Management implementiert (REQ-AUTH-007, REQ-AUTH-008)

**Kontext**: Password-Change (PATCH /api/v1/auth/password) und Password-Reset (Admin: POST /api/v1/admin/users/:id/reset → Token; User: POST /api/v1/auth/reset/:token) implementiert.
**Entscheidung**: Reset-Token SHA-256 gehasht in DB, 15min TTL, einmalig nutzbar. Kein E-Mail-Versand — Admin gibt Token manuell weiter (on-prem Kontext).
**Spec-Lücke**: Keine — entspricht Spec. E-Mail-Versand wäre Nice-to-have für SaaS.
**Resolved**: `src/routes/auth.ts`, `src/routes/admin.ts`, `src/schema.ts` (2026-06-10)

## F-API-015: ID-Generierung Race Condition + Code-Duplikation

**Kontext**: `generateId()` war in `routes/invariants.ts` und `mcp.ts` dupliziert. Lud alle IDs in-memory (`SELECT id FROM invariants WHERE id LIKE ...`) und iterierte — ineffizient und nicht race-safe bei parallelen Requests.
**Entscheidung**: Shared `invariant-service.ts` mit `generateInvariantId()`. Nutzt `SQL MAX()` statt Array-Reduktion. SQLite serialisiert Writes automatisch (WAL-Mode), Race-Condition bei Parallelbetrieb somit akzeptabel.
**Spec-Lücke**: Keine — ID-Format war spezifiziert, Mechanismus nicht.
**Resolved**: `src/invariant-service.ts` (2026-06-10)

## F-API-016: Auth-Middleware Error-Logging

**Kontext**: `catch` in Session-Verification war silent — DB-Fehler, Crypto-Fehler, etc. sahen für Operator wie "expired session" aus. Keine Observability.
**Entscheidung**: Unerwartete Fehler werden mit `console.error` geloggt. Erwartete JWT-Expiration-Fehler werden nicht geloggt (Log-Noise).
**Spec-Lücke**: Keine — betrifft Operations, nicht Spec.
**Resolved**: `src/middleware/auth.ts` (2026-06-10)

## F-API-017: Spec-Compliance ~98% — MCP Tool-Lücke + Bootstrap-Verhalten

**Kontext**: Systematischer Spec-Code-Vergleich ergab: (1) `get_protocol_entry` fehlt als MCP-Tool, (2) Bootstrap skippt still statt mit Fehler abzubrechen wenn `ADMIN_EMAIL` fehlt.
**Entscheidung**: (1) `get_protocol_entry` MCP-Tool nachgerüstet. (2) Silent-Skip ist sicherer für Container-Starts ohne Umgebungsvariablen (z.B. Healthcheck-Container). Spec angepasst.
**Spec-Lücke**: `spec/auth.md` REQ-AUTH-001 implizierte harten Fehler — Spec angepasst.
**Resolved**: `src/mcp.ts` (get_protocol_entry), `spec/auth.md` (REQ-AUTH-001 soft-start) (2026-06-10)

## F-API-018: OWASP ZAP — fehlende Security-Header

**Kontext**: Erster ZAP Full-API-Scan (117 PASS, 0 FAIL, 2 WARN). Zwei fehlende Response-Header gemeldet:
- WARN-10021: `X-Content-Type-Options` Header Missing
- WARN-90004: `Cross-Origin-Resource-Policy` Header Missing or Invalid

**Entscheidung**: Globale Hono-Middleware setzt beide Header auf allen Responses (`nosniff` / `same-origin`).
**Spec-Lücke**: Keine Security-Header-Anforderungen in Spec. Gehört unter cross-cutting (HTTP-Hardening). Kein eigenes REQ nötig — allgemeine Best Practice.
**Resolved**: `src/index.ts` — Security-Header-Middleware (2026-06-10)

## F-API-019: Retry-After Header bei Account-Lockout fehlte

**Kontext**: REQ-AUTH-005 fordert `Retry-After` Header bei 423. War nicht implementiert.
**Entscheidung**: `c.header("Retry-After", "900")` (15 Min) auf dem 423-Response.
**Spec-Lücke**: Keine — war spezifiziert, nur übersehen.
**Resolved**: `src/routes/auth.ts` (2026-06-10)

## F-API-020: Session-Invalidierung bei User-Lock

**Kontext**: REQ-AUTH-010 fordert dass Lock aktive Sessions invalidiert. JWT ist stateless — nach Ausstellung weiter gültig. Risiko: Gesperrter Agent-Operator hat noch 7 Tage Zugriff.
**Entscheidung**: Middleware prüft `users.status` nach JWT-Verifikation. 1 DB-Query pro Session-Request (SQLite in-process, <0.1ms). Gesperrter User → sofort 401.
**Spec-Lücke**: Keine — war spezifiziert, Implementierung fehlte.
**Resolved**: `src/middleware/auth.ts` (2026-06-10)

## F-API-021: Sliding Window Session (REQ-AUTH-004)

**Kontext**: Spec fordert "7 Tage Sliding Window (verlängert sich bei Aktivität)". Aktuell: 7d fest ab Login.
**Entscheidung**: Bewusst nicht implementiert. 7d fester Ablauf ist gängige Praxis, Sliding verkompliziert Client-Handling (neues Cookie bei jedem Request). Kein Sicherheitsrisiko.
**Accepted**: v1 — bei Bedarf in v2 nachrüsten. (2026-06-10)

## F-API-022: Labels statt customFields — EAV-Tabelle statt JSON-Blob

**Kontext**: `customFields` war als `Record<string, string>` JSON-Blob im Schema definiert, aber nie in der DB materialisiert (Spalte fehlte in prod). User braucht strukturierte Kategorisierung (Querschnittsthemen wie i18n, a11y, security) zusätzlich zum Scope (Arbeitsbereich/Projekt).
**Entscheidung**: `customFields` entfernt, durch `labels` ersetzt (EAV-Tabelle `invariant_labels`). Scope bleibt als dediziertes Feld (primäre Navigationsachse). Labels sind Key-Value (`{ "aspect": "i18n", "team": "frontend" }`), filterbar via `?labels.aspect=i18n`.
**Spec-Lücke**: Entity-Spec definierte `customFields` ohne Angabe wie Filterung/Indizierung funktioniert. Labels-Konzept jetzt in Entity-Spec dokumentiert.
**Resolved**: `spec/entities/invariant.md`, `spec/invariant-management.md` (REQ-MGMT-004), `ARCHITECTURE.md`, Schema + Routes + MCP + OpenAPI (2026-06-10)

## F-API-023: Label-Filter Performance bei vielen Invarianten

**Kontext**: Label-Filter lädt aktuell matching IDs per Label-Query und nutzt `IN (...)` auf invariants. Bei >10k Invarianten mit vielen Labels wird das Sub-Select-Pattern ineffizient.
**Entscheidung**: Für MVP akzeptabel (Self-Hosted, kleine bis mittlere Datenmengen). SQLite-Index auf `invariant_labels(key, value)` fehlt noch im Schema — sollte ergänzt werden wenn Performance-Probleme auftreten.
**Spec-Lücke**: Keine Performance-Anforderungen für Labels spezifiziert.
**Resolved**: Index `idx_labels_key_value` + `idx_labels_invariant_id` in `src/schema.ts` (2026-06-10)

## F-API-024: Labels-Tests fehlen

**Kontext**: Bestehende 81 Tests decken Labels nicht ab. Kein Test für Create/Read/Update/Filter mit Labels.
**Entscheidung**: Tests müssen ergänzt werden (Create mit Labels, GET enthält Labels, Label-Filter, Update/Delete Labels).
**Spec-Lücke**: Keine — Testlücke, nicht Spec-Lücke.
**Resolved**: `src/__tests__/invariants.test.ts` — 10 Label-Tests (2026-06-10)

## F-API-025: GET /auth/me Route fehlte

**Kontext**: Frontend ruft `GET /api/v1/auth/me` zur Session-Prüfung auf (REQ-UI-024). Route war nicht im Backend implementiert → 404 statt 401. Funktionierte zufällig weil der Frontend-API-Client non-2xx als "unauthentifiziert" behandelt.
**Entscheidung**: Route ergänzt. Gibt 200 + `{ id, email, role }` bei gültiger Session, 401 ohne Session.
**Spec-Lücke**: `spec/auth.md` definiert keinen expliziten Session-Check-Endpoint. Sollte als REQ-AUTH-018 ergänzt werden.
**Resolved**: `src/routes/auth.ts` → `GET /me`, `src/__tests__/auth-errors.test.ts` (2026-06-10)

## F-API-026: Login-Timing verrät Account-Existenz

**Kontext**: Login mit nicht-existierendem User antwortet in ~2ms (kein Argon2), mit existierendem User in ~35ms (Argon2-Verify). Triviale Account-Enumeration per Timing möglich.
**Entscheidung**: Dummy-Argon2-Verify bei unbekanntem User. Response-Zeit jetzt ~30ms in beiden Fällen.
**Spec-Lücke**: Kein REQ definiert Constant-Time-Verhalten. INV-AUTH-012 ergänzt.
**Resolved**: `spec/auth.md` → INV-AUTH-012, `src/routes/auth.ts` → Dummy-Hash (2026-06-13)

## F-API-027: Account-Lock-Status ohne Passwort offenbart

**Kontext**: Lock-Check fand vor Passwort-Verify statt. Angreifer konnte per 423 vs 401 Rückschluss auf Account-Status ziehen — Information Disclosure.
**Entscheidung**: Passwort-Verify vor Lock-Check. Nur bei korrektem Passwort + gesperrtem Account → 423.
**Spec-Lücke**: Kein REQ definiert Reihenfolge. INV-AUTH-013 ergänzt.
**Resolved**: `spec/auth.md` → INV-AUTH-013, `src/routes/auth.ts` → Verify-first (2026-06-13)

## F-API-028: Retry-After hardcoded auf 900s

**Kontext**: Retry-After Header war immer 900, unabhängig von tatsächlicher Restzeit. Bei Admin-Lock (kein Ablauf) war 900s inhaltlich falsch.
**Entscheidung**: Tatsächliche Restzeit berechnen. Admin-Lock: eigene Fehlermeldung ohne Retry-After.
**Spec-Lücke**: REQ-AUTH-005 definiert Retry-After, aber nicht die Berechnung. Implizit klar.
**Resolved**: `src/routes/auth.ts` → dynamische Berechnung + Admin-Lock-Meldung (2026-06-13)

## F-API-029: Lockout-Zähler ohne Zeitfenster (REQ-AUTH-005)

**Kontext**: Spec fordert Lockout nach 10 Fehlversuchen "innerhalb 15 Minuten". Code zählt global ohne Reset — 10 Versuche über Wochen/Monate sperren den Account dauerhaft.
**Entscheidung**: `failedLoginWindowStart` Feld ergänzt. Fenster-Logik: wenn letzter Fehlversuch >15 Min her → Zähler auf 1 reset. Nur 10 Versuche innerhalb eines 15-Min-Fensters → Lock.
**Spec-Lücke**: Keine — REQ-AUTH-005 war korrekt, Implementierung fehlte.
**Resolved**: `src/routes/auth.ts` + `src/schema.ts` (2026-06-13)

## F-API-030: ADMIN_RESET=true wird bei jedem Start ausgeführt (REQ-AUTH-019)

**Kontext**: Spec forderte einmalige Ausführung. Aber: ADMIN_RESET ist ein Notfall-Mechanismus ("ausgesperrt, brauche Zugang"). Einmal-Flag würde den Mechanismus unbrauchbar machen.
**Entscheidung**: Wiederholbarer Reset — bewusste Design-Entscheidung. Prominente Console-Warnung bei jedem Reset ("Remove ADMIN_RESET from environment NOW!"). Spec REQ-AUTH-019 angepasst.
**Accepted**: Operator-Verantwortung + prominente Warnung reicht. (2026-06-13)

## F-API-031: Audit-Log-Backend fehlt (REQ-UI-062)

**Kontext**: Settings-UI erwartet ein Audit-Log (Admin-Aktionen: Lock, Unlock, Invite, Token-Revoke, Role-Change). Backend-Routes führen Aktionen aus, persistieren aber keine Log-Einträge.
**Entscheidung**: Schema `system_logs` und audit.service.ts implementiert. Logs werden in den jeweiligen Service-Methoden geschrieben und über `GET /api/v1/admin/system-log` bereitgestellt.
**Spec-Lücke**: REQ-UI-062 definiert welche Events geloggt werden. Schema + Persist-Logik fehlen komplett.
**Resolved**: code/api/src/routes/admin.ts & src/services/audit.service.ts (2026-06-16)

## F-API-032: Session ist Fixed-Window statt Sliding-Window (REQ-AUTH-004)

**Kontext**: Spec: "7 Tage Sliding Window (verlängert sich bei Aktivität)". Code: Feste 7d ab Login.
**Entscheidung**: Bereits in F-API-021 als Accepted dokumentiert. Hier nur Referenz.
**Accepted**: Bewusste Entscheidung, v1 akzeptabel. Siehe F-API-021. (2026-06-13)

## F-API-033: Invite-Tokens wurden im Klartext gespeichert (INV-AUTH-008)

**Kontext**: Security-Review ergab: Invite-Tokens waren als Plaintext in der DB, während System-Tokens und Password-Resets korrekt gehasht wurden.
**Entscheidung**: Schema geändert (`token` → `tokenHash`), SHA-256-Hashing bei Erstellung, Lookup per Hash. Klartext-Token nur einmalig in API-Response/stdout.
**Resolved**: Implementiert in auth.ts, routes/auth.ts, routes/admin.ts, schema.ts (2026-06-13)

## F-API-034: ADMIN_RESET konnte bei vergessenem Entfernen wiederholt triggern

**Kontext**: `ADMIN_RESET=true` löschte bei jedem Start den Admin-User und erzeugte einen neuen Invite. Vergisst man die Variable zu entfernen, wird der Admin bei jedem Restart gelöscht.
**Entscheidung**: One-shot Guard: Wenn bereits ein offener (ungenutzter, nicht-abgelaufener) Invite für die Admin-Email existiert, wird der Reset übersprungen.
**Resolved**: Implementiert in auth.ts (2026-06-13)

## F-API-035: Login-Schema erlaubte Passwörter < 10 Zeichen

**Kontext**: Security-Review: Login-Schema hatte `min(1)`, obwohl gültige Passwörter immer ≥ 10 Zeichen lang sind. Ungültige Versuche verbrauchen unnötig Argon2-CPU-Zeit.
**Entscheidung**: `loginSchema` auf `min(10)` gesetzt. Kürzere Passwörter werden mit 400 abgelehnt (kein Timing-Leak, da Zod vor Argon2 prüft).
**Resolved**: Implementiert in routes/auth.ts (2026-06-13)

## F-API-036: User-Deletion-Endpoint fehlt (INV-AUTH-006, DSGVO Art. 17)

**Kontext**: Compliance-Review: `DELETE /api/v1/admin/users/:id` mit Hard-Delete + Anonymisierung (`createdBy`/`updatedBy` → `[deleted]`) fehlt im Code.
**Entscheidung**: —
**Spec-Lücke**: Spezifiziert in `spec/auth.md` (REQ: User Deletion). Implementierung fehlt vollständig.
**Resolved**: code/api/src/routes/admin.ts (2026-06-16)

## F-API-037: AI-Label im Frontend nicht sichtbar (INV-COMPL-003, EU AI Act Art. 50)

**Kontext**: Compliance-Review: `source: "ai"` wird korrekt serverseitig gesetzt und persistiert, aber im Frontend ist kein Badge/Label für AI-generierte Einträge sichtbar.
**Entscheidung**: —
**Spec-Lücke**: Spezifiziert in `spec/invariant-management-ui.md` (Requirement: New Entry Markers) — 🤖-Icon + Badge. Nicht implementiert.
**Accepted**: AI-Label wird bewusst weggelassen, um die UI clean zu halten (2026-06-16)

## F-API-038: Fehlende DB-Indexes (Performance)

**Kontext**: Performance-Review: `invariants` (status, severity, lastTestedAt, createdAt) und `protocolEntries` (invariantId, testedAt, result) haben keine Indexes. Wird bei >1000 Einträgen zum Problem.
**Entscheidung**: —
**Spec-Lücke**: Keine — rein technische Optimierung. In `schema.ts` ergänzen.
**Resolved**: DB-Indizes existieren bereits in code/api/src/schema.ts (2026-06-16)

## F-API-039: Business Logic in Routes statt Service Layer

**Kontext**: Code-Review: Alle Routes (invariants, protocol, auth, admin) enthalten direkt Drizzle-Queries und Business-Logik. Kein Service-Layer außer `invariant-service.ts` (nur ID-Generierung).
**Entscheidung**: —
**Spec-Lücke**: Keine — architektonische Entscheidung. Refactoring bei wachsender Komplexität.
**Accepted**: Für MVP-Größe akzeptabel. Service-Layer bei >500 LOC pro Route. (2026-06-15)

## F-API-040: Password-Reset-Route undokumentiert

**Kontext**: Spec-Alignment-Review: `POST /api/v1/auth/reset/:token` existiert im Code, hat aber keine REQ in `spec/auth.md`.
**Entscheidung**: Endpoint in der Spec dokumentiert (Redeem Password Reset).
**Spec-Lücke**: Feature existiert, Spec fehlt. REQ in auth.md ergänzen.
**Resolved**: spec/auth.md (2026-06-13)

## F-API-041: Protocol für archivierte Invarianten möglich

**Kontext**: Invariant-Gaps-Review: Prüfergebnisse können für Invarianten im Status `archived` eingetragen werden. Das widerspricht dem Read-Only-Charakter von archivierten Einträgen.
**Entscheidung**: Erlaubt. Archivierte Invarianten können weiterhin geprüft werden (historische Nachprüfung). Nur Feld-Edits sind verboten.
**Spec-Lücke**: INV-PROT-006 verbot es fälschlicherweise — als veraltet markiert.
**Resolved**: `spec/protocol-logging.md` → INV-PROT-006 veraltet, Code-Guard entfernt (2026-06-15)

## F-API-042: source-Feld hat keine formale REQ in Entity-Spec

**Kontext**: AGENTS.md definiert "Jede Erstellung durch AI MUSS `source: 'ai'` tragen." Diese Regel ist implementiert (F-API-010), aber in `spec/entities/invariant.md` existiert keine eigenständige REQ dafür. Die Regel lebt nur in AGENTS.md — nicht maschinenprüfbar, nicht im Spec-Linter erfassbar.
**Entscheidung**: Bereits abgedeckt durch INV-MGMT-006 in `spec/invariant-management.md`: "`source` set server-side from auth context, never from client".
**Spec-Lücke**: Keine — war ein Fehlalarm, die REQ existiert.
**Resolved**: Kein Änderungsbedarf — INV-MGMT-006 deckt ab. (2026-06-15)

## F-API-043: Selbstlöschung von Administratoren nicht blockiert

**Kontext**: In `code/api/src/services/user.service.ts` verhindert die Methode `deleteUser` zwar das Löschen des initialen Administrators, blockiert jedoch nicht, dass ein angemeldeter Administrator sein eigenes Konto löscht (`user.id === auth.userId`).
**Entscheidung**: Selbstlöschung in `userService.deleteUser` blockiert.
**Spec-Lücke**: Keine explizite Spezifikation zum Verbot der Selbstlöschung in `spec/auth.md`, jedoch ein funktionales Risiko.
**Resolved**: `spec/auth.md` → User Deletion (2026-06-17)

## F-API-044: Nicht-atomare invite/reset Einlösung

**Kontext**: In `code/api/src/services/auth.service.ts` werden bei `redeemInvite` und `redeemReset` die Datenbankoperationen zum Anlegen/Aktualisieren des Benutzers und zum Entwerten des Tokens (`markInviteUsed` / `markResetUsed`) nacheinander und nicht in einer gemeinsamen Transaktion ausgeführt. Bei einem Ausfall dazwischen verbleibt das Token als unbenutzt.
**Entscheidung**: Transaktionen für `redeemInvite` und `redeemReset` eingeführt.
**Spec-Lücke**: Keine. Technische Unzulänglichkeit.
**Resolved**: `spec/auth.md` → Invitation & Reset (2026-06-17)

## F-API-045: Fehlende limit/offset Validierung in MCP-Tools

**Kontext**: Die MCP-Tools `list_invariants` und `list_protocol_entries` validieren `limit` und `offset` in `mcp.ts` nicht auf Nicht-Negativität. Wenn negative Zahlen übergeben werden, führt dies zu einem Drizzle/SQLite-Laufzeitfehler (`RangeError`).
**Entscheidung**: Schema-Validierungen in `mcp.ts` verschärft.
**Spec-Lücke**: Keine.
**Resolved**: `spec/cross-cutting/stack.md` → MCP-Sektion (2026-06-17)

## F-API-046: Fehlende Sicherheitsheader (X-Frame-Options, CSP)

**Kontext**: In `code/api/src/index.ts` werden zwar `X-Content-Type-Options` und `Cross-Origin-Resource-Policy` gesetzt, jedoch fehlen die Header `X-Frame-Options` (Schutz vor Clickjacking) und `Content-Security-Policy` (CSP) komplett.
**Entscheidung**: Sicherheitsheader in `index.ts` Middleware ergänzt.
**Spec-Lücke**: Keine.
**Resolved**: `spec/cross-cutting/stack.md` → API-Sektion (2026-06-17)

## F-API-047: Information Disclosure durch unzensierte SQLite/Drizzle-Laufzeitfehler

**Kontext**: In `mcp.ts` und den REST-Endpunkten werden Fehler aus der Datenbank (z.B. Verletzungen von Unique Constraints oder SQLite-Syntaxfehler) ungefiltert über `e.message` an den Client zurückgegeben. Dies offenbart Details über das Datenbankschema.
**Entscheidung**: Fehlerbehandlung `handleRouteError` und MCP `sanitizeMcpError` maskieren Laufzeitfehler.
**Spec-Lücke**: Keine.
**Resolved**: `spec/cross-cutting/stack.md` → API-Sektion (2026-06-17)

## F-API-048: Fehlende Algorithmen-Einschränkung bei JWT-Verifizierung

**Kontext**: Die JWT-Verifizierung in `code/api/src/middleware/auth.ts` schränkt die erlaubten Algorithmen nicht explizit auf `['HS256']` ein, was potenziell die Tür für Algorithmen-Verwirrungs-Angriffe (Key Confusion) öffnet.
**Entscheidung**: Algorithmen in `jwtVerify` auf `['HS256']` eingeschränkt.
**Spec-Lücke**: Keine.
**Resolved**: `spec/auth.md` → Token Validation (2026-06-17)

## F-API-049: Diskrepanz zwischen AGENTS.md und Datenmodell bezüglich source-Feld

**Kontext**: `AGENTS.md` deklariert `source` als unveränderliches Feld der Entitäten, das serverseitig auf `"ai"` gesetzt werden muss. Die Tabellendefinition von `invariants` in `schema.ts` sowie das Datenmodell in `spec/entities/invariant.md` besitzen jedoch kein `source`-Feld, weswegen die Information zur Herkunft der Invariante nicht in der Invarianten-Tabelle selbst persistiert wird.
**Entscheidung**: Spalte `source` zu `invariants` und `protocol_entries` hinzugefügt.
**Spec-Lücke**: Diskrepanz zwischen GTM/Agenten-Regeln und dem Entity-Datenmodell.
**Resolved**: `spec/entities/invariant.md` & `spec/entities/protocol.md` → Datenmodell (2026-06-17)

## F-API-050: Fehlende Foreign-Key-Constraints im Schema

**Kontext**: Im Datenbankschema in `code/api/src/schema.ts` fehlen Fremdschlüssel-Beziehungen (Foreign Key Constraints) bei allen Tabellenverknüpfungen (z.B. `.references(() => invariants.id)` bei `invariantLabels.invariantId` und `protocolEntries.invariantId`). Dies gefährdet die referenzielle Integrität bei direkten DB-Operationen.
**Entscheidung**: Foreign Keys und Cascade Deletes im Schema ergänzt.
**Spec-Lücke**: Keine.
**Resolved**: `spec/cross-cutting/stack.md` → DB-Schema (2026-06-17)

## F-API-051: Verwaiste User-IDs in Invites nach Benutzerlöschung

**Kontext**: Bei der Benutzerlöschung (`deleteUser` in `userService.ts`) werden Referenzen in `invariants`, `protocolEntries` und `systemTokens` anonymisiert, offene oder genutzte Einladungen (`invites`) in der Datenbank, die von dem gelöschten Benutzer erstellt wurden, behalten jedoch dessen alte `createdBy`-User-ID. Dies hinterlässt verwaiste IDs in der `invites`-Tabelle.
**Entscheidung**: Anonymisierungsmethode für `invites` bei Benutzerlöschung hinzugefügt.
**Spec-Lücke**: Keine.
**Resolved**: `spec/auth.md` → User Deletion (2026-06-17)

## F-API-052: Invariante ID-Überschreibung durch Object Spread

**Kontext**: Bei der Erstellung einer Invariante in `invariantService.createInvariant` wird der übergebene `fields`-Record nach dem Generieren der ID per Spread-Operator entpackt (`id, ...fields`). Falls der Client (z. B. bei MCP oder direkten Service-Aufrufen) eine `id` im Payload mitsendet, überschreibt dies die serverseitig generierte ID.
**Entscheidung**: —
**Spec-Lücke**: Keine (Implementierungs-Qualität).
**Resolved**: code/api/src/services/invariant.service.ts (2026-06-18)

## F-API-053: Fehlender Datenbank-Index auf `invariants(updatedAt)`

**Kontext**: Beim Abfragen der Invarianten mit dem Status `inactive` oder `archived` sortiert das Repository das Ergebnis nach `invariants.updatedAt` absteigend. Es gibt jedoch keinen Index auf dieser Spalte, was bei größeren Datenmengen zu Full-Table-Scans führt.
**Entscheidung**: —
**Spec-Lücke**: Keine (Datenbank-Performance).
**Resolved**: code/api/src/schema.ts (2026-06-18)

## F-API-054: Redundanter Left-Join bei der Zählung von Protokolleinträgen

**Kontext**: In `protocolRepository.queryAndCount` wird für die Bestimmung der Gesamtanzahl der Einträge (`countResult`) ein Left-Join mit der Tabelle `invariants` durchgeführt. Dieser Join ist nur notwendig, wenn nach Invarianten-Schweregraden (`severity`) gefiltert wird, und erzeugt ansonsten unnötigen Performance-Overhead.
**Entscheidung**: —
**Spec-Lücke**: Keine (Datenbank-Performance).
**Resolved**: code/api/src/repositories/protocol.repository.ts (2026-06-18)

## F-API-055: `ADMIN_RESET` umgeht Benutzer-Anonymisierung

**Kontext**: Wenn die Umgebungsvariable `ADMIN_RESET=true` gesetzt ist, löscht der Bootstrap-Prozess den existierenden Admin-Benutzer per direktem DB-Delete (`db.delete(users)...`). Hierbei werden verknüpfte Invarianten, System-Token, Einladungen und Logeinträge nicht anonymisiert oder aufgeräumt, was verwaiste Fremdschlüssel-IDs hinterlässt.
**Entscheidung**: `ADMIN_RESET` führt jetzt eine vollständige Transaktions-Anonymisierung und Aufräumung aller Referenzen durch (äquivalent zu einer regulären Benutzerlöschung).
**Spec-Lücke**: Keine (Integritäts-Fehler).
**Resolved**: `code/api/src/auth.ts` (2026-06-18)

## F-API-056: Zu offene Dateiberechtigungen für sensitive Datei `jwt.key`

**Kontext**: Der automatisch generierte JWT-Signaturschlüssel wird mittels `fs.writeFileSync` mit Standard-Dateiberechtigungen (z.B. `0644`) im Datenverzeichnis abgelegt. Auf Mehrbenutzersystemen können andere lokale Benutzer den privaten Schlüssel auslesen.
**Entscheidung**: —
**Spec-Lücke**: Keine (Security).
**Resolved**: code/api/src/auth.ts (2026-06-18)

## F-API-057: System-Token prüfen nicht den Aktivitätsstatus des Erstellers

**Kontext**: Bei der Authentifizierung mittels System-Token prüft die API, ob das Token gültig und nicht abgelaufen ist. Es wird jedoch nicht geprüft, ob der Benutzer, der das Token erstellt hat (`token.createdBy`), noch aktiv oder überhaupt im System vorhanden ist (z. B. nach einer Löschung/Sperrung).
**Entscheidung**: —
**Spec-Lücke**: Keine (Security).
**Resolved**: code/api/src/middleware/auth.ts (2026-06-18)

## F-API-058: Fehlende Herkunfts-Information (source) in System-Audit-Logs

**Kontext**: Die Audit-Protokolle (`system_logs`) erfassen nicht standardmäßig, ob eine administrative Aktion durch einen menschlichen Nutzer (Session) oder einen AI-Agenten (System-Token) ausgeführt wurde. Lediglich bei der Invariantenerstellung wird dies im `meta`-Feld erfasst, bei allen anderen Aktionen fehlt diese Information.
**Entscheidung**: —
**Spec-Lücke**: Keine (Compliance/Traceability).
**Accepted**: Herkunft ist direkt im Feld `actorEmail` (entweder Nutzer-E-Mail oder `"Token: <Name>"`) ablesbar. Keine zusätzliche Spalte erforderlich. (2026-06-18)

## F-API-059: Nicht-idempotentes Verhalten bei Statusübergängen

**Kontext**: Ein Statusübergang auf denselben Zustand (z. B. von `active` zu `active`) führt in `invariantService.changeStatus` zu einem `409 Conflict` Fehler, da der Zielzustand nicht in den erlaubten Folgezielen enthalten ist. Dies verletzt das REST-Idempotenzprinzip.
**Entscheidung**: —
**Spec-Lücke**: Keine.
**Resolved**: code/api/src/services/invariant.service.ts (2026-06-18)

## F-API-060: Fehlende HTTP 405 Behandlung für unsupported HTTP-Methoden auf Collections

**Kontext**: Wenn eine HTTP-Methode, die für eine Collection nicht unterstützt wird (z. B. `DELETE /api/v1/protocol`), aufgerufen wird, antwortet die API mit `404 Not Found`, da kein Hono-Route-Handler registriert ist. Korrekt wäre ein `405 Method Not Allowed`.
**Entscheidung**: —
**Spec-Lücke**: Keine (REST API Standards).
**Resolved**: code/api/src/routes/admin.ts & code/api/src/routes/protocol.ts & code/api/src/routes/invariants.ts (2026-06-18)

## F-API-061: Logikfehler bei der Filterung nach mehreren Werten desselben Label-Keys

**Kontext**: Wenn man Invarianten nach mehreren Werten desselben Label-Keys filtert (z. B. `team=frontend` und `team=backend`), schlägt die SQL-Kombination fehl. In `invariant.repository.ts` wird fälschlicherweise `COUNT(DISTINCT key) = length` geprüft. Da beide dieselbe Spalte `key` besitzen, ist die Anzahl der unterschiedlichen Keys immer `1`, was ungleich `2` ist, und somit leere Ergebnisse liefert.
**Entscheidung**: —
**Spec-Lücke**: Keine (Fehler in der SQL-Filter-Logik).
**Resolved**: code/api/src/repositories/invariant.repository.ts (2026-06-18)

## F-API-062: Unbehandelte JSON-Parsing-Fehler bei fehlerhaften Request-Payloads

**Kontext**: Wenn ein Client fehlerhaften JSON-Code an Hono-Endpoints (z. B. `/api/v1/invariants`) sendet, fängt der Hono-Body-Parser den Parse-Fehler nicht ab. Das führt zu einem ungefilterten 500er-Laufzeitfehler mit Stacktrace im Hono-Logger anstelle eines sauberen 400 Bad Request.
**Entscheidung**: —
**Spec-Lücke**: Keine (API-Robustheit).
**Resolved**: code/api/src/index.ts (2026-06-18)

## F-API-063: Fehlender Unique-Constraint auf Labels

**Kontext**: Das Schema in `schema.ts` für `invariant_labels` erlaubt das Speichern von exakt identischen Key-Value-Duplikaten pro Invariante (z. B. `(INV-001, team, frontend)` doppelt). Dies bläht die DB unnötig auf.
**Entscheidung**: —
**Spec-Lücke**: Keine (DB-Design).
**Resolved**: code/api/src/schema.ts (2026-06-18)

## F-API-064: Fehlendes Rate-Limiting auf sensitiven Authentifizierungs-Endpunkten

**Kontext**: Endpoints wie `/login`, `/invite/:token` und `/reset/:token` besitzen kein IP-basiertes Rate-Limiting. Zwar sperrt das System nach 10 Fehlversuchen ein bestimmtes Benutzerkonto, ein Angreifer kann jedoch verteilte Credentials-Stuffing-Angriffe (Brute-Force horizontal über viele Accounts) durchführen.
**Entscheidung**: Für v1 als ausreichend bewertet, da System primär On-Premise betrieben wird.
**Spec-Lücke**: Keine (Sicherheitsstandard).
**Accepted**: Für On-Premise-MVP ausreichend; IP-basiertes Rate-Limiting wird für SaaS-Betrieb in v2 nachgerüstet. (2026-06-18)

## F-API-065: MCP-Schnittstelle (/mcp) ist unauthentifiziert und umgeht Sicherheitskontrollen

**Kontext**: Der MCP-Routing-Pfad `/mcp` ist in `index.ts` komplett von der `authMiddleware` ausgenommen und führt auch im Controller keine Signatur- oder Token-Prüfungen durch. Jeder Netzwerkteilnehmer kann ungehindert MCP-Tools zur Manipulation aller Daten aufrufen.
**Entscheidung**: —
**Spec-Lücke**: Keine (Sicherheitslücke).
**Resolved**: code/api/src/routes/mcp.ts (2026-06-18)

## F-API-066: Passwortstärke-Validierung (Länge vs. Komplexität)

**Kontext**: Die Passwort-Validierung erzwingt nur eine Mindestlänge von 10 Zeichen. Starre Regeln für Groß-/Kleinschreibung/Zahlen führen oft zu unsicheren Wörtern.
**Entscheidung**: Für v1 wird die Mindestlänge von 10 Zeichen akzeptiert.
**Spec-Lücke**: Keine.
**Accepted**: 10 Zeichen Länge ist für v1 ausreichend. In v2 wird die Integration einer Entropie-Bibliothek wie `zxcvbn` empfohlen. (2026-06-18)

## F-API-067: Fehlende Audit-Logs bei Passwort-Resets

**Kontext**: Weder das Anfordern eines Passwort-Reset-Links (`/users/:id/reset`) durch einen Admin noch das Einlösen des Tokens (`/reset/:token`) durch den Nutzer erzeugen Einträge in den `system_logs`, obwohl dies hochgradig sicherheitsrelevant ist.
**Entscheidung**: —
**Spec-Lücke**: `spec/system-log.md` definiert keine Log-Vorgaben für Password-Resets.
**Resolved**: code/api/src/services/user.service.ts & code/api/src/services/auth.service.ts & code/api/src/routes/admin.ts & code/api/src/routes/auth.ts (2026-06-18)

## F-API-068: Unverschlüsselte persönliche Nutzerdaten (GDPR/DSGVO)

**Kontext**: Personenbezogene E-Mail-Adressen werden im Klartext in den Tabellen `invites`, `users` und `system_tokens` gespeichert. Bei einem Einbruch oder einem DB-Leak sind alle Nutzer-E-Mails direkt kompromittiert.
**Entscheidung**: Für v1 wird ruhende Verschlüsselung (Encryption at Rest) auf Host/Volume-Ebene als ausreichend erachtet.
**Spec-Lücke**: Keine Vorgabe zur Verschlüsselung ruhender Daten (Encryption at Rest) in der Spec.
**Accepted**: Datenbank-seitige Verschlüsselung wird für v2 vorgemerkt. (2026-06-18)

## F-API-069: System Log erfasst keine Quell-IP-Adressen

**Kontext**: Die Audit-Logs (`system_logs`) erfassen zwar den Akteur (`actorEmail`), jedoch nicht dessen Quell-IP-Adresse. Zur forensischen Verfolgung bei unautorisierten Admin-Aktionen ist die IP-Erfassung Standard.
**Entscheidung**: —
**Spec-Lücke**: Keine.
**Resolved**: code/api/src/schema.ts & code/api/src/middleware/auth.ts & code/api/src/services/audit.service.ts & code/api/src/routes/auth.ts (2026-06-18)

## F-API-070: Passwort-Änderung erzeugt keine Audit-Logs

**Kontext**: Die Passwort-Änderung in `authService.changePassword` aktualisiert zwar das Passwort in der Datenbank, erzeugt jedoch im Gegensatz zu Passwort-Resets (`redeemReset`) keine System-Audit-Logs in `system_logs`. Da es sich um ein kritisches Sicherheitsereignis handelt, sollte jede Passwortänderung nachvollziehbar protokolliert werden.
**Entscheidung**: `authService.changePassword` protokolliert die Passwortänderung nun atomar in den System-Audit-Logs.
**Spec-Lücke**: Keine (Sicherheits-Audit).
**Resolved**: `code/api/src/services/auth.service.ts` & `code/api/src/routes/auth.ts` (2026-06-18)

## F-API-071: Docker-Prozess läuft als Root-User in Produktion

**Kontext**: Die im `Dockerfile` definierte Produktionsumgebung führt den Node.js-Prozess standardmäßig als Root-User aus. Es wird nicht auf den vorkonfigurierten unprivilegierten `node`-User der Alpine-Basis gewechselt. Dies stellt ein Sicherheitsrisiko (Container Breakout) in Produktion dar.
**Entscheidung**: Der Container-Prozess wurde auf den unprivilegierten `node`-User umgestellt, und die Dateiberechtigungen wurden entsprechend angepasst.
**Spec-Lücke**: Keine (Container-Sicherheit).
**Resolved**: `Dockerfile` (2026-06-18)

## F-API-072: Anforderung eines neuen Passwort-Resets invalidiert bestehende ausstehende Reset-Tokens nicht

**Kontext**: Wenn ein Administrator einen Passwort-Reset für einen Benutzer auslöst, wird ein neuer Token-Eintrag generiert. Vorherige ungenutzte und noch nicht abgelaufene Reset-Token für denselben Benutzer verbleiben jedoch aktiv und können weiterhin eingelöst werden. Dies ermöglicht es, dass mehrere aktive Passwort-Reset-Links parallel existieren.
**Entscheidung**: `userService.createPasswordReset` setzt nun alle unbenutzten Reset-Token desselben Benutzers vor Generierung eines neuen Tokens auf `usedAt = now`.
**Spec-Lücke**: Keine (Sicherheits-Best-Practices).
**Resolved**: `code/api/src/services/user.service.ts` (2026-06-18)

## F-API-073: Fehlen standardmäßiger HTTP-Sicherheitsheader (CSP, HSTS, X-Frame-Options)

**Kontext**: Der Hono-Server konfiguriert standardmäßig nur `X-Content-Type-Options` und `Cross-Origin-Resource-Policy`. Sicherheitsrelevante Header wie `Content-Security-Policy` (CSP), `Strict-Transport-Security` (HSTS) und `X-Frame-Options` (Schutz gegen Clickjacking) fehlen gänzlich.
**Entscheidung**: Die HTTP-Header `Content-Security-Policy`, `Strict-Transport-Security` und `X-Frame-Options` wurden als Standard-Middleware in Hono konfiguriert.
**Spec-Lücke**: Keine (Transport- & Header-Sicherheit).
**Resolved**: `code/api/src/index.ts` (2026-06-18)

## F-API-074: Keine Unique-Constraint auf E-Mail-Einladungen (Invites) im DB-Schema

**Kontext**: Die Tabelle `invites` erlaubt das mehrfache Eintragen desselben E-Mail-Empfängers mit unterschiedlichen aktiven Token. Es fehlt eine Unique-Einschränkung, um zu verhindern, dass für eine E-Mail-Adresse mehrere ausstehende Einladungen parallel in der DB existieren.
**Entscheidung**: Bei Generierung einer neuen Einladung in `userService.createInvite` werden alle bisherigen unbenutzten Einladungs-Token für dieselbe E-Mail-Adresse auf `usedAt = now` gesetzt.
**Spec-Lücke**: Keine (Datenbankintegrität).
**Resolved**: `code/api/src/services/user.service.ts` (2026-06-18)

## F-API-075: Fehlender Schutz von unveränderlichen Feldern bei Updates auf Service-Ebene

**Kontext**: In `invariantService.updateInvariant` wird das `fields`-Objekt direkt via Spread (`...fields`) in das Update-Objekt kopiert. Sollten hierüber schreibgeschützte Attribute wie `id`, `createdAt`, `createdBy` oder `source` übergeben werden, würden diese ungehindert an die Datenbank gesendet. Der Schutz erfolgt derzeit nur implizit auf Routing-Ebene durch Zod-Validierungsschemata.
**Entscheidung**: In `invariantService.updateInvariant` werden die Felder `id`, `createdAt`, `createdBy` und `source` explizit aus den Eingabewerten gelöscht, um Manipulationen auf Service-Ebene auszuschließen.
**Spec-Lücke**: Keine (Robuste Implementierung von AGENTS.md Regeln).
**Resolved**: `code/api/src/services/invariant.service.ts` (2026-06-18)

## F-API-076: Fehlendes IP-basiertes Rate-Limiting auf login- und token-sensitiven Endpunkten

**Kontext**: Die API besitzt an kritischen Endpunkten wie `/login` oder den Token-Verifikationen kein IP-basiertes Rate-Limiting. Ein Angreifer kann Brute-Force-Angriffe (z. B. horizontales Credential-Stuffing) durchführen, ohne blockiert zu werden.
**Entscheidung**: Für das Free-MVP wird IP-basiertes Rate-Limiting auf Infrastruktur-Ebene (WAF/Reverse-Proxy) delegiert.
**Spec-Lücke**: Keine (Security).
**Accepted**: Für On-Premise-MVP ausreichend. Anwendungseigenes dynamisches Rate-Limiting ist Teil des Premium-SaaS-Sicherheitskonzepts. (2026-06-18)

## F-API-077: Invarianten-Statusänderungen überprüfen keine HITL-Rollenberechtigungen

**Kontext**: Gemäß `AGENTS.md` erfordern Statusübergänge (außer der Archivierung) ein menschliches Review (HITL). Der Endpunkt `PATCH /api/v1/invariants/:id/status` erlaubt jedoch die Transition durch jede authentifizierte Session, unabhängig davon, ob es sich um den dafür qualifizierten Benutzer handelt.
**Entscheidung**: Die Free-Variante unterscheidet lediglich grob zwischen Administratoren und normalen Benutzern ohne feingranulare Rechte.
**Spec-Lücke**: Keine (HITL-Rechte-Enforcement).
**Accepted**: Rollenbasiertes Rechtemodell (RBAC) inkl. dedizierten Review- und Freigabeworkflows (HITL-Rollen) ist ein Premium-Feature. (2026-06-18)

## F-API-078: Invalide HTTP 405 Rückgabe bei GET-Requests auf nicht-existente Item-IDs unter system-log

**Kontext**: Der Hono-Router gibt bei einem GET-Request auf `/api/v1/admin/system-log/:id` ein `405 Method Not Allowed` zurück, da für den Pfad `/system-log/:id` nur der All-Handler registriert ist. Da es jedoch gar keine GET-Methode für ein einzelnes System-Log-Item gibt, müsste hier stattdessen ein `404 Not Found` zurückgeliefert werden.
**Entscheidung**: Der Route-Handler für `/system-log/:id` gibt für GET-Anfragen nun `404 Not Found` zurück, während für andere HTTP-Methoden `405 Method Not Allowed` zurückgeliefert wird.
**Spec-Lücke**: Keine (REST API Standards).
**Resolved**: `code/api/src/routes/admin.ts` (2026-06-18)

## F-API-079: Fehlende Absicherung gegen direkte DB-Löschung bei Protokollen und Logs (kein Hard-Delete-Schutz)

**Kontext**: Obwohl die HTTP-Endpoints keine DELETE-Methoden registriert haben, existiert auf Datenbankebene (z.B. Trigger oder Constraints) kein Schutz gegen versehentliches oder absichtliches Löschen von Protokolleinträgen oder System-Logs durch Programmierfehler.
**Entscheidung**: Der API-Schutz (Fehlen von DELETE-Endpunkten) ist für das MVP ausreichend.
**Spec-Lücke**: Keine (Audit Trail Unveränderlichkeit).
**Accepted**: Unveränderliche Protokolle mit Hardware-/Datenbank-seitigen Löschschutz-Garantien (WORM) sind Teil der Premium/Enterprise-Lizenzierung. (2026-06-18)

## F-API-080: System-Tokens werden bei Löschung des Erstellers ungültig

**Kontext**: Im Auth-Middleware-Check wird der Status des Token-Erstellers geprüft. Nach der Benutzerlöschung wird `createdBy` jedoch zu `"[deleted]"` anonymisiert. Dies führt in der Middleware dazu, dass der Creator nicht gefunden wird, wodurch das Token abgewiesen wird. Dies widerspricht der Spec, laut der System-Tokens den Creator überdauern müssen.
**Entscheidung**: Die Auth-Middleware prüft den Creator-Status nur, wenn `createdBy` ungleich `"[deleted]"` ist.
**Spec-Lücke**: Keine.
**Resolved**: `code/api/src/middleware/auth.ts` & `src/__tests__/auth-security.test.ts` (2026-06-18)

## F-API-081: Fehlende CORS-Policy-Konfiguration und Transport-Sicherheits-Tests

**Kontext**: In `code/api/src/index.ts` ist Hono's `cors` Middleware nicht konfiguriert, obwohl das stack.md Spec-Dokument `CORS_ORIGIN` als Umgebungsvariable vorsieht. Zudem fehlen Integrationstests, um die korrekte Auslieferung der Transport- und Security-Header zu validieren.
**Entscheidung**: CORS-Middleware in `code/api/src/index.ts` konfiguriert, die die Origin dynamisch aus `process.env.CORS_ORIGIN` ausliest. Integrationstests für alle Security-Header und CORS-Verhalten in `auth-security.test.ts` ergänzt.
**Spec-Lücke**: Keine.
**Resolved**: `code/api/src/index.ts` & `src/__tests__/auth-security.test.ts` (2026-06-18)

## F-API-082: MCP-Route übergeht Anonymisierungs-Check bei Token-Erstellern

**Kontext**: In `code/api/src/routes/mcp.ts` wird die Gültigkeit des System-Tokens geprüft, indem die Existenz und der Lock-Status des Erstellers in der `users`-Tabelle abgefragt werden. Bei gelöschten Usern ist `token.createdBy` zu `"[deleted]"` anonymisiert. Ohne Sonderbehandlung schlägt der User-Lookup fehl und führt zu `401 Unauthorized`, obwohl das Token laut Spec die Deletion des Erstellers überdauern soll.
**Entscheidung**: Logik-Fix analog zu F-API-080 erforderlich (creator check skippen, falls `createdBy === "[deleted]"`).
**Spec-Lücke**: Keine.
**Resolved**: `code/api/src/routes/mcp.ts` (2026-06-18)

## F-API-083: Inkonsistente Response-Datenstruktur bei Statusänderungen

**Kontext**: In `code/api/src/services/invariant.service.ts` gibt `changeStatus` entweder das unveränderte `existing` (aus `invariantRepository.findById`) oder das aktualisierte Objekt via `invariantRepository.findById` zurück. Beiden Pfaden fehlen jedoch die aufgelösten Labels und das Feld `createdByDisplay`, welche bei allen anderen CRUD-Endpoints vorhanden sind. Dies führt zu Inkonsistenzen im Client.
**Entscheidung**: Die Methode `changeStatus` muss das vollständig aggregierte Objekt über `getInvariant(id)` zurückgeben.
**Spec-Lücke**: Keine (Implementierungs-Qualität).
**Resolved**: `code/api/src/services/invariant.service.ts` (2026-06-18)


## F-API-084: Fehlender Lösch- und Manipulationsschutz auf Datenbankebene (WORM)

**Kontext**: Audit-Logs (`system_logs`) und Protokolle (`protocol_entries`) sind laut Konzept unveränderliche Nachweise (Append-Only). Während die API keine Update/Delete-Methoden hierfür bereitstellt, fehlen datenbankseitige Schutzmaßnahmen (z. B. Trigger oder constraints), um Manipulationen per direktem SQL-Zugriff zu unterbinden.
**Entscheidung**: Für das Free-MVP reicht die API-Restriktion. Datenbankseitige Härtung (WORM/Append-Only Trigger) wird als Premium-Feature eingestuft.
**Spec-Lücke**: Keine.
**Accepted**: WORM/Append-Only-Garantien auf DB-Ebene sind Premium v2 Features. (2026-06-18)

## F-API-085: Fehlende ISO-8601 Validierung für Datums-Suchfilter (testedAfter/testedBefore)

**Kontext**: Die API-Endpunkte für Protokolle (`GET /api/v1/protocol`) erlauben das Filtern nach `testedAfter` und `testedBefore`. Diese Parameter werden jedoch im `listQuerySchema` lediglich als einfache Strings ohne Validierung auf ISO-8601-Format entgegengenommen, was bei ungültigen Eingaben zu SQLite/Drizzle-Laufzeitfehlern führt.
**Entscheidung**: —
**Spec-Lücke**: Keine (API-Robustheit).
**Resolved**: —

## F-API-086: Speicherleck bei unsauber getrennten MCP-Client-Verbindungen

**Kontext**: Der MCP-Routing-Pfad `/mcp` speichert aktive Client-Transporte in einer globalen in-memory `transports` Map. Wenn ein Client abrupt die Verbindung trennt, ohne ein ordentliches Schließen zu triggern, verbleibt der Transport-Eintrag unbegrenzt in der Map, was bei vielen Verbindungen zu Speicherlecks (Memory Leaks) führt.
**Entscheidung**: —
**Spec-Lücke**: Keine (Operations/Stabilität).
**Resolved**: —

## F-API-087: Fehlende Unique-Constraints auf Protokoll-Label-Zuordnungen im Schema

**Kontext**: Die Tabelle `protocol_labels` erlaubt das mehrfache Abspeichern identischer Key-Value-Labels für denselben Protokolleintrag. Es existiert im Schema kein Unique Constraint / Unique Index auf `(protocol_id, key)` wie bei `invariant_labels`.
**Entscheidung**: —
**Spec-Lücke**: Keine (Datenbankintegrität).
**Resolved**: —

## F-API-088: Stateless JWT-Session-Widerrufs-Lücke (Session Revocation Gap)

**Kontext**: Das System verwendet statusfreie (stateless) JWT-Token zur Benutzerauthentifizierung. Bei einer Passwortänderung oder einem Passwort-Reset verbleiben andere aktive Sessions auf anderen Geräten gültig, da kein Server-seitiger Session-Widerruf (Blacklist oder stateful Session-Store) implementiert ist.
**Entscheidung**: Für das Free-MVP ausreichend.
**Spec-Lücke**: Keine.
**Accepted**: Zentraler Session-Widerruf und Session-Management (Session-Blacklisting/Active Session Revocation) sind Premium/Enterprise-Features. (2026-06-18)

## F-API-089: Fehlendes Rate-Limiting auf Passwort-Reset- & Invite-Einlösungs-Endpunkte

**Kontext**: Die sensitiven Endpunkte zur Einlösung von Passwörtern (`POST /api/v1/auth/reset/:token`) und Einladungen (`POST /api/v1/auth/invite/:token`) besitzen kein anwendungsseitiges Rate-Limiting. Ein Angreifer kann beliebig viele Anfragen absenden und Brute-Force/Credential-Stuffing-Angriffe versuchen.
**Entscheidung**: Für das Free-MVP ausreichend.
**Spec-Lücke**: Keine (Sicherheits-Best-Practices).
**Accepted**: Schutz vor Brute-Force auf Einlösungs-Endpunkte wird im Free-Scope an die Infrastruktur (Reverse-Proxy/WAF) delegiert. Dynamisches anwendungseigenes Rate-Limiting ist Teil des Premium-Sicherheitskonzepts. (2026-06-18)

## F-API-090: Fehlende Enterprise-Konfiguration für Key-Management und Berechtigungen

**Kontext**: Der JWT-Signaturschlüssel (`jwt.key`) wird ohne konfigurierbaren Key-Manager (KMS) oder verschlüsselte Vaults direkt im Standardverzeichnis abgelegt. Es existiert keine Enterprise-Berechtigungsstruktur für Host-Level-Key-Zugriffe.
**Entscheidung**: Für das Free-MVP ausreichend.
**Spec-Lücke**: Keine.
**Accepted**: Enterprise Key Management (KMS/Vault Integration) und Group-Read-Permissions auf Deployment-Ebene sind Premium-Features. (2026-06-18)

## F-API-091: Nicht-atomare Datenbankoperationen bei Bootstrap und Reset

**Kontext**: Im Bootstrap- und Notfall-Reset-Prozess in `auth.ts` werden nach der Benutzerlöschung (die in einer Transaktion läuft) das neue Einladungstoken außerhalb der Transaktion in die Datenbank eingefügt. Schlägt dieser Schritt fehl, verbleibt das System in einem inkonsistenten Zustand.
**Entscheidung**: —
**Spec-Lücke**: Keine (Datenbank-Atomarität).
**Resolved**: —

## F-API-092: API akzeptiert Protokolleinträge für Invarianten im Status `pending`

**Kontext**: Laut Spezifikation ist der Status `pending` ein Entwurfs- bzw. Vorschlagszustand für Invarianten. Das Backend erlaubt es jedoch, Protokolleinträge (Testergebnisse) gegen `pending` Invarianten über `POST /api/v1/protocol` zu registrieren, ohne dies abzuweisen.
**Entscheidung**: Protokollierung gegen ausstehende (pending) Invarianten ist vollumfänglich erlaubt. Dies ermöglicht es automatisierten Agenten/CI-Skripten, Ergebnisse zu melden, bevor der Mensch den Entwurf manuell aktiviert hat (Auto-Drafting).
**Spec-Lücke**: Keine.
**Accepted**: Absichtlich so konzipiert, um nahtlose Integration mit automatisierten Test-Runnern zu ermöglichen. (2026-06-18)

## F-API-093: Fehlende administrative Auditierung detaillierter Statusänderungskommentare

**Kontext**: Bei Invarianten-Statusänderungen (z. B. Aktivierung durch den Menschen - HITL) können keine Begründungen oder detaillierte Review-Kommentare an den System-Audit-Log übergeben und persistiert werden.
**Entscheidung**: Für das Free-MVP ausreichend.
**Spec-Lücke**: Keine.
**Accepted**: Erweiterte Audit-Logs mit Freigabe-Begründungen, Vier-Augen-Prinzip-Kommentaren und HITL-Workflow-Transition-Metadaten sind Premium-Features. (2026-06-18)

## F-API-094: Persistenz fest an better-sqlite3 (sync) gebunden — kein Postgres-Pfad

**Kontext**: Das GTM/Scale-Gate-Konzept verspricht PostgreSQL als ungated Backend, aber `db.ts` ist hart an `better-sqlite3` gebunden und der gesamte Datenzugriff nutzt synchrone, sqlite-spezifische Terminatoren (`.all()`/`.get()`/`.run()`) und synchrone `db.transaction((tx) => …)`. Postgres-Treiber (`pg`) sind asynchron — ohne Portabilitätsschicht ist kein Backend-Wechsel möglich.
**Entscheidung**: Eigene Persistenz-Spec mit Backend-Port-Grenze, deterministischer Backend-Auswahl (`DATABASE_URL` > `DATABASE_PATH` > SQLite), Verhaltensparität und Pro-Dialekt-Migrations. Code-Folge: Portabilitäts-Refactor auf async/`await`-Stil (SQLite zuerst), dann Postgres-Backend.
**Spec-Lücke**: Kein Spec definierte den Persistenz-Mechanismus; das Backend-Thema lag nur als Lizenz-Aussage im Scale-Gate.
**Resolved**: `spec/persistence.md` → gesamte Spec; `spec/cross-cutting/stack.md` → Datenbank-/Env-Sektion; `spec/scale-gate.md` → Verweis (2026-06-24)

## F-API-095: `referenceUrl` fehlt im OpenAPI-Dokument (Contract-Drift)

**Kontext**: Beim Generieren der CLI-Typen aus `/api/v1/openapi.json` (via `openapi-typescript`) fiel auf, dass `referenceUrl` im OpenAPI-Dokument komplett fehlt — weder im `Invariant`-Schema noch im Create-/Patch-Body. Die übrige API führt das Feld aber überall: DB-Schema (`schema.ts`, `NOT NULL`), Routen (`routes/invariants.ts`, `z.string().url()` required bei Create, optional bei Patch) und MCP-Tool. Die Spec führt ebenfalls (`spec/invariant-management.md`, REQ + INV-MGMT-007). Nur `openapi.ts` hing zurück → jeder OpenAPI-Konsument (CLI, ZAP, Docs) sah einen falschen Contract.
**Entscheidung**: `referenceUrl` in `openapi.ts` nachgezogen, deckungsgleich zu `routes/invariants.ts`: `Invariant`-Schema (`z.string()`), Create-Body (`z.string().url()`), Patch-Body (`z.string().url().optional()`). CLI-Typen anschließend neu generiert.
**Spec-Lücke**: Keine — die Spec (INV-MGMT-007) war korrekt, die OpenAPI-Deklaration lag zurück (Code-hinkt-Spec, kein Spec-Loch).
**Resolved**: `code/api/src/openapi.ts` → Invariant/Create/Patch an `spec/invariant-management.md` (INV-MGMT-007) angeglichen (2026-06-24)

## F-API-096: INV-DB-004 Boundary-Pfad weicht von der Spec ab und ist nicht maschinenprüfbar

**Kontext**: `spec/persistence.md` (INV-DB-004 + Szenario „No driver imports outside the persistence module") formuliert die Treiber-/Dialekt-Grenze wörtlich auf den Ordner `src/persistence/`. Der Code legt die Boundary aber nicht in einen Ordner, sondern auf vier Module im `src`-Root: `db.ts` (Treiberwahl + Pool/Client + Migrator), `tables.ts` (aktive Tabellenauswahl), `schema.ts` (sqlite-core) und `schema.pg.ts` (pg-core). Funktional ist die Grenze sauber (alle `pg`/`@libsql`/`drizzle-orm/*-core`/`*/migrator`-Imports liegen in diesen Modulen), aber (a) der Pfadname in der Spec stimmt nicht, und (b) der Invariant war nur per Code-Review geschützt — kein automatischer Test, obwohl Repo-Konvention für kritische Invarianten Maschinenprüfbarkeit fordert. Nebenbefund: einige Tests importierten direkt aus `schema.js` (SQLite-Dialekt) statt aus `tables.js` (backend-neutral) UND nutzten die spec-verbotenen SQLite-Sync-Terminatoren `.run()`/`.get()`/`.all()` (bei node-postgres nicht vorhanden) — dadurch lief die Test-Suite faktisch nur gegen SQLite, nur `parity.test.ts` war backend-neutral.
**Entscheidung**: Boundary maschinenprüfbar gemacht durch einen Boundary-Lint-Test, der den Quellbaum scannt und Treiber-/Dialekt-/Migrator-Importe außerhalb der Boundary-Module als Fehler meldet. Die vier Boundary-Module (`db.ts`/`tables.ts`/`schema.ts`/`schema.pg.ts`) wurden zudem physisch nach `src/persistence/` verschoben (`git mv` für getrackte Dateien), alle ~42 externen Importstellen sowie die beiden `drizzle.config*.ts`-Schema-Pfade nachgezogen; intra-Boundary-Imports bleiben relativ. Damit ist der Pfad `src/persistence/` real und der Boundary-Lint exemptiert genau dieses Verzeichnis.
**Spec-Lücke**: `spec/persistence.md` band den Invariant an einen Pfad, der zunächst nicht gebaut war; Szenario war nicht ausführbar.
**Resolved**: `spec/persistence.md` → INV-DB-004 + Requirement „Backend Port Boundary" + Szenario auf die Boundary-Modulgruppe umformuliert; Module nach `code/api/src/persistence/` verschoben; `code/api/src/__tests__/persistence-boundary.test.ts` → neuer enforcement-Test; Nebenbefund behoben: alle Test-Suiten von `schema.js` auf `tables.js` umgestellt und SQLite-Sync-Terminatoren (`.run()`/`.get()`/`.all()`) entfernt (→ await-Builder bzw. `.then((r) => r[0])`); gesamte Suite jetzt **150/150 gegen echtes Postgres** verifiziert (zuvor nur 7/7 parity) (2026-06-26)






# FINDINGS

Erkenntnisse und Spec-Lücken aus der Frontend-Implementierung.

## Format

```
## F-FE-NNN: <Titel>

**Kontext**: Was wurde gebraucht / ist aufgefallen.
**Entscheidung**: Was implementiert wurde.
**Spec-Lücke**: Welche Spec das hätte abdecken sollen.
**Resolved**: `<spec-datei>` → <sektion> (<datum>) | **Accepted**: <begründung> (<datum>) | —
```

Nummerierung: `F-FE-NNN` — fortlaufend, keine Wiederverwendung.
Status: `Resolved` (in Spec überführt), `Accepted` (bewusst so gelassen), `—` (offen).

---

## F-FE-001: App-Sprache Englisch statt Deutsch

**Kontext**: Spec (accessibility.md REQ-A11Y-011) hatte ursprünglich `lang="de"`. Für maximale Reichweite und internationale Nutzbarkeit ist Englisch die bessere Wahl als Default.
**Entscheidung**: `<html lang="en">`, i18n als spätere Erweiterung möglich.
**Spec-Lücke**: Keine explizite Festlegung der UI-Sprache in einer Spec.
**Resolved**: `spec/cross-cutting/i18n.md` (2026-06-10)

## F-FE-002: Vite 8 + Svelte 5 — TypeScript 6 als Default

**Kontext**: `create-vite@9` scaffolded mit TypeScript ~6.0 statt dem in stack.md genannten `^5.4.0`. Svelte 5.55+ erfordert TS 6.
**Entscheidung**: TS 6 akzeptiert — stack.md Mindestversion ist eine Untergrenze, kein Pin.
**Spec-Lücke**: stack.md sagte `typescript (dev) ^5.4.0`.
**Resolved**: `spec/cross-cutting/stack.md` → Paketversionen auf `^6.0.0` (2026-06-10)

## F-FE-003: Vite 8 statt Vite 6

**Kontext**: stack.md spezifizierte `vite ^6.0.0`. `create-vite@9` installiert Vite 8.
**Entscheidung**: Vite 8 akzeptiert — semver-kompatibel, Breaking Changes betreffen uns nicht.
**Spec-Lücke**: stack.md Mindestversion war veraltet.
**Resolved**: `spec/cross-cutting/stack.md` → Paketversionen auf `^8.0.0` (2026-06-10)

## F-FE-004: /auth/me Endpoint fehlte — Session-Check gab 404

**Kontext**: `checkSession()` ruft `GET /api/v1/auth/me` auf. Route existierte im Backend nicht → 404. Funktionierte zufällig weil der API-Client jeden non-2xx als "unauthentifiziert" behandelt.
**Entscheidung**: Route `GET /auth/me` im Backend ergänzt. Gibt 200 + User-Daten bei gültiger Session, 401 ohne.
**Spec-Lücke**: Kein REQ definierte den `/auth/me` Endpoint explizit. REQ-UI-024 sagte "Session prüfen", nicht wie.
**Resolved**: `code/api/src/routes/auth.ts` → `GET /auth/me` Route, `src/__tests__/auth-errors.test.ts` (2026-06-10)

## F-FE-005: "Session expired" Hinweis nach Invite-Einlösung

**Kontext**: Nach Invite-Einlösung → `#/login` zeigte "Session expired. Please sign in again." obwohl nie eine Session existierte. Der globale 401-Handler setzte `sessionExpiredHint = true` auch wenn der User noch nie eingeloggt war.
**Entscheidung**: Hinweis wird nur gesetzt wenn `authState === 'authenticated'` (User war vorher eingeloggt).
**Spec-Lücke**: REQ-UI-031 sagte "Hinweis SOLL angezeigt werden" — aber nicht unter welcher Bedingung.
**Resolved**: `code/frontend/src/lib/auth.svelte.ts` → Conditional check (2026-06-10)

## F-FE-006: Bestätigungsdialog bleibt nach Confirm kurz sichtbar

**Kontext**: Bei Token-Widerruf und User-Löschung blieb der Confirm-Dialog kurz sichtbar weil `confirmAction` erst *nach* der async Action zurückgesetzt wurde.
**Entscheidung**: Dialog-State wird *vor* der Action geschlossen — sofortiges visuelles Feedback.
**Spec-Lücke**: Keine REQ für Dialog-Timing. UX-Detail.
**Resolved**: `code/frontend/src/components/Admin.svelte` → `confirmYes()` Reihenfolge (2026-06-10)

## F-FE-007: Lock-Meldung in Sekunden statt menschenfreundlich

**Kontext**: "Account locked. Try again in 900 seconds." — Nutzer rechnen nicht in Sekunden.
**Entscheidung**: Über 60s → Minuten anzeigen. `formatWait()` Hilfsfunktion.
**Spec-Lücke**: REQ-UI-026 sagte nur "Wartezeit anzeigen", nicht das Format.
**Resolved**: `spec/auth-ui.md` → REQ-UI-026 präzisiert, `Login.svelte` → `formatWait()` (2026-06-13)

## F-FE-008: Passwort-Anforderung nicht vor Eingabe sichtbar (Invite/Reset)

**Kontext**: Kein Hinweis auf 10-Zeichen-Minimum bevor User tippt. Erst nach Submit oder Browser-Validierung erfährt der User die Anforderung.
**Entscheidung**: "Minimum 10 characters" Hint unter dem Passwort-Feld.
**Spec-Lücke**: REQ-UI-027/028 definierte keinen Passwort-Hint.
**Resolved**: `spec/auth-ui.md` → REQ-UI-027/028 ergänzt, `Invite.svelte` + `ResetPassword.svelte` (2026-06-13)

## F-FE-009: Kein hidden username-Field für Passwort-Manager (Invite/Reset)

**Kontext**: Passwort-Manager können Credentials nicht korrekt zuordnen ohne `autocomplete="username"` Feld.
**Entscheidung**: Hidden `<input type="hidden" autocomplete="username" value="">` hinzugefügt.
**Spec-Lücke**: REQ-UI-027/028 definierte keine Passwort-Manager-Kompatibilität.
**Resolved**: `spec/auth-ui.md` → REQ-UI-027/028 ergänzt, `Invite.svelte` + `ResetPassword.svelte` (2026-06-13)

## F-FE-010: Client-seitiges Routing bricht bei URLs mit Trailing Slashes

**Kontext**: Der clientseitige Router (`code/frontend/src/lib/router.svelte.ts`) gleicht Pfade ohne Berücksichtigung von Trailing Slashes ab. URLs wie `/protocol/` oder `/review/` führen zu keinem Match in `simpleRoutes` und fallen fälschlicherweise stumm auf das Dashboard zurück.
**Entscheidung**: Pfade im Router vor dem Matching normalisiert (Slashes am Ende entfernt).
**Spec-Lücke**: Keine.
**Resolved**: `code/frontend/src/lib/router.svelte.ts` (2026-06-17)

## F-FE-011: Unbenutzte Imports in Kernkomponenten

**Kontext**: In `ProtocolList.svelte` wird `renderMarkdown` importiert, aber im Template nie verwendet. In `Modal.svelte` wird `onDestroy` importiert, aber nicht genutzt. Solche ungenutzten Imports erhöhen das Bundle-Größen-Overhead und blähen den Code unnötig auf.
**Entscheidung**: Unbenutzte Imports gelöscht.
**Spec-Lücke**: Keine.
**Resolved**: `code/frontend/src/components/ProtocolList.svelte` & `common/Modal.svelte` (2026-06-17)

## F-FE-012: Unvollständige Passwort-Manager Integration

**Kontext**: Bei der Behebung von F-FE-009 wurde ein verstecktes Username-Feld hinzugefügt, dieses ist jedoch fest auf `value=""` gesetzt. Um Passwort-Managern das Speichern und Zuordnen der Credentials korrekt zu ermöglichen, sollte das Feld dynamisch an die E-Mail des Benutzers gebunden sein (`value={email}`).
**Entscheidung**: Hidden Username-Input an Email gebunden; Passwort-Resets laden Email über neue GET-Route.
**Spec-Lücke**: Keine.
**Resolved**: `code/frontend/src/components/Invite.svelte` & `ResetPassword.svelte` (2026-06-17)

## F-FE-013: Verstoß gegen REQ-A11Y-013 in der Tab-Navigation

**Kontext**: Die Haupt-Navigationsleiste (`nav-links` in `App.svelte`) deklariert keine ARIA-Rollen für Tablists (`role="tablist"`) und Tabs (`role="tab"`). Zudem fehlt die Kennzeichnung des aktiven Tabs per `aria-selected="true"`, was Screenreader-Nutzern die Orientierung erschwert.
**Entscheidung**: ARIA-Attribute (`role="tablist"`, `role="tab"`, `aria-selected`) in Navigation integriert.
**Spec-Lücke**: Keine.
**Resolved**: `code/frontend/src/App.svelte` (2026-06-17)

## F-FE-014: Verstoß gegen REQ-A11Y-012 im Invarianten-Editor

**Kontext**: Im `InvariantEditor.svelte` werden serverseitige Validierungsfehler (z. B. ungültige URLs) nur als pauschales "Validation failed" im Kopfbereich angezeigt. Es gibt keine Verknüpfung der Fehlermeldung zum fehlerhaften Feld (z. B. via `aria-describedby` oder direkter visueller Zuweisung).
**Entscheidung**: Feld-spezifische Validierungsfehler aus `ApiError.details` mappen; Inputs mit `aria-invalid` und `aria-describedby` gekoppelt.
**Spec-Lücke**: Keine.
**Resolved**: `code/frontend/src/components/InvariantEditor.svelte` & `lib/api.ts` (2026-06-17)

## F-FE-015: Verstoß gegen REQ-A11Y-009 bei Einstellungs-Dialogen

**Kontext**: Die Löschbestätigungen, Sperrbestätigungen und Einmal-Token-Anzeige-Overlays in `SettingsUsers.svelte` und `SettingsTokens.svelte` sind als nackte Div-Overlays implementiert, statt die zugängliche `<Modal>`-Komponente zu nutzen. Dadurch fehlt ihnen jeglicher Focus-Trap, sie reagieren nicht auf `Escape` zum Schließen und stellen den Fokus nach dem Schließen nicht an die aufrufende Schaltfläche zurück.
**Entscheidung**: Div-Overlays durch barrierefreie `<Modal>`-Komponente mit Focus-Trap und Escape-Handler ersetzt.
**Spec-Lücke**: Keine.
**Resolved**: `code/frontend/src/components/SettingsUsers.svelte` & `SettingsTokens.svelte` (2026-06-17)

## F-FE-016: Fehlen eines UI-Bereichs zum manuellen Loggen von Protokolleinträgen

**Kontext**: Obwohl das Backend und die MCP-Schnittstelle die Erstellung von Verifikationsprotokollen unterstützen (`POST /api/v1/protocol`), existiert in der Web-Oberfläche (SPA) keine Eingabemaske, um Protokolleinträge manuell zu erstellen. Menschliche Tester sind auf externe API-Clients angewiesen.
**Entscheidung**: Manueller Eintrag über die UI ist explizit nicht vorgesehen; Protokolleinträge werden automatisiert über Agenten/MCP bzw. die API erzeugt.
**Spec-Lücke**: Keine.
**Accepted**: Laut spec/protocol-logging-ui.md explizit nicht im Scope für v1/MVP (2026-06-18)


## F-FE-017: UUID-Anzeige im Verifikations-Feed bei >200 Invarianten

**Kontext**: Der Verifikations-Feed auf dem Dashboard löst Invarianten-IDs in lesbare Titel auf, indem er im In-Memory-Array `invariants` sucht. Da dort nur die ersten 200 Invarianten geladen werden, werden Invarianten, die außerhalb dieser Grenze liegen, im Feed fälschlicherweise als rohe UUIDs angezeigt.
**Entscheidung**: —
**Spec-Lücke**: Keine (UX-Bug).
**Resolved**: code/frontend/src/components/Dashboard.svelte (2026-06-18)

## F-FE-018: Fehlende Barrierefreiheit bei readonly Eingabefeldern in Einstellungen-Modals

**Kontext**: Die Modale zur Anzeige des generierten Einladungs-Links (`SettingsUsers.svelte`) und des API-Keys (`SettingsTokens.svelte`) enthalten schreibgeschützte `<input>`-Elemente. Diesen Feldern fehlen verknüpfte `<label>`-Elemente oder `aria-label`/`aria-labelledby`-Attribute, wodurch sie für Screenreader-Nutzer unzugänglich sind.
**Entscheidung**: Die schreibgeschützten Eingabefelder in `SettingsUsers.svelte` und `SettingsTokens.svelte` wurden mit entsprechenden `aria-label` und `aria-describedby` Attributen ausgestattet. Ein interaktives Demobeispiel wurde in die Developer Sandbox (`Sandbox.svelte`) integriert.
**Spec-Lücke**: Keine (A11y/Accessibility).
**Resolved**: `SettingsUsers.svelte`, `SettingsTokens.svelte`, `Sandbox.svelte` (2026-06-18)

## F-FE-019: Hartcodierte englische Texte in allen UI-Komponenten (Fehlende i18n-Infrastruktur)

**Kontext**: Sämtliche Texte in den Svelte-Komponenten (Dashboard, Liste, Details, Einstellungen, etc.) sind fest auf Englisch im Code codiert. Es gibt keine Übersetzungsdateien und kein i18n-Framework, um das System zu lokalisieren (z. B. auf Deutsch).
**Entscheidung**: Für v1 wird Englisch als Standardsprache akzeptiert.
**Spec-Lücke**: `spec/cross-cutting/i18n.md` fordert Lokalisierbarkeit, die Implementierung fehlt vollständig.
**Accepted**: Englisch ist für v1 ausreichend und gängig (2026-06-18)

## F-FE-020: Hartcodierte Formatierung von Datum und Uhrzeit

**Entscheidung**: Zentrales Lokalisierungs-Modul `date.ts` implementiert, das die Formate des Browsers/Systems nutzt. Alle UI-Komponenten umgestellt.
**Spec-Lücke**: Keine (i18n-Fehler).
**Resolved**: `code/frontend/src/lib/date.ts` & Komponenten-Refactoring (2026-06-18)

## F-FE-021: Tastatur-Inzugänglichkeit des Passwort-Sichtbarkeits-Toggles durch `tabindex="-1"`

**Kontext**: Das Passwort-Eingabefeld (`PasswordInput.svelte`) besitzt eine Schaltfläche zum Ein-/Ausblenden des Passworts. Diese Schaltfläche ist mit `tabindex="-1"` versehen, wodurch sie aus der Tastatur-Tabreihenfolge ausgeschlossen ist. Reine Tastaturnutzer können diese Funktionalität somit nicht erreichen.
**Entscheidung**: —
**Spec-Lücke**: Keine (A11y/WCAG 2.1.1).
**Resolved**: code/frontend/src/components/PasswordInput.svelte (2026-06-18)

## F-FE-022: Fehlender UI-Indikator für Invarianten im Status `pending`

**Kontext**: Invarianten, die neu angelegt werden, haben den Status `pending` (Entwurf/Vorschlag). In der UI gibt es jedoch keinen visuellen Warnhinweis oder Infotext, der klarmacht, dass diese Invarianten erst von einem Menschen aktiviert werden müssen, bevor Verifikationsläufe dafür durchgeführt werden können.
**Entscheidung**: —
**Spec-Lücke**: Keine (Usability/UX).
**Resolved**: code/frontend/src/components/InvariantDetail.svelte (2026-06-18)

## F-FE-023: Ineffiziente Paginierungs-Steuerung

**Kontext**: Die Listen-Paginierung in `InvariantList.svelte` und `SettingsLog.svelte` erlaubt lediglich das Blättern zur nächsten/vorherigen Seite. Bei hunderten oder tausenden Einträgen ist es unmöglich, direkt zu einer bestimmten Seite zu springen oder die Seitengröße (limit) anzupassen.
**Entscheidung**: —
**Spec-Lücke**: Keine (Usability/UX).
**Resolved**: code/frontend/src/components/InvariantList.svelte & code/frontend/src/components/SettingsLog.svelte (2026-06-18)

## F-FE-024: Usability-Sackgasse im Passwort-Reset-Flow

**Kontext**: Das Formular zum Zurücksetzen des Passworts (`ResetPassword.svelte`) besitzt keinen Link zurück zur Login-Ansicht. Klickt ein Benutzer irrtümlich auf einen Reset-Link oder möchte den Vorgang abbrechen, muss er die URL manuell im Browser manipulieren, um wieder auf das Login-Formular zu gelangen.
**Entscheidung**: —
**Spec-Lücke**: Keine (UX-Bug).
**Resolved**: code/frontend/src/components/ResetPassword.svelte & code/frontend/src/components/Invite.svelte (2026-06-18)

## F-FE-025: Fehlende Barrierefreiheit bei Key-Value Inputs im Invarianten-Editor

**Kontext**: Im Invarianten-Editor (`InvariantEditor.svelte`) können benutzerdefinierte Labels hinzugefügt werden. Die hierfür dynamisch generierten Eingabefelder für Schlüssel (`key`) und Wert (`value`) besitzen weder ein `<label>`-Element noch ein `aria-label`, wodurch sie für Screenreader unzugänglich sind.
**Entscheidung**: —
**Spec-Lücke**: Keine (A11y-Richtlinien).
**Resolved**: code/frontend/src/components/InvariantEditor.svelte (2026-06-18)

## F-FE-026: Ungültige ARIA-Rollen auf Tabellenzeilen in Detail-Ansichten

**Kontext**: In `InvariantDetail.svelte` und `ProtocolList.svelte` sind Tabellenzeilen (`<tr>`) mit `role="link"` versehen, um sie als klickbar zu kennzeichnen. Dies bricht die semantische ARIA-Tabellenstruktur (ein `row` darf kein `link` sein). Korrekt wäre die Platzierung des Links in einer Tabellenzelle (`<td>`).
**Entscheidung**: —
**Spec-Lücke**: Keine (HTML/A11y-Fehler).
**Resolved**: code/frontend/src/components/InvariantDetail.svelte & code/frontend/src/components/ProtocolList.svelte (2026-06-18)

## F-FE-027: Handgeschriebene relative Datumsformatierung statt Standard-Web-APIs

**Kontext**: In `InvariantList.svelte` und anderen Komponenten wird die relative Zeit (z. B. `5m ago`, `2h ago`) über ein selbstgeschriebenes Skript berechnet und formatiert. Dies erschwert spätere Lokalisierungen und ist fehleranfällig. Die moderne Web-API `Intl.RelativeTimeFormat` löst dies nativ und voll lokalisiert.
**Entscheidung**: —
**Spec-Lücke**: Keine (i18n-Best-Practices).
**Resolved**: `code/frontend/src/lib/date.ts` & Svelte components (2026-06-18)

## F-FE-028: Ungültige ARIA-Rollen auf Tabellenzeilen in Invarianten-Liste

**Kontext**: In `InvariantList.svelte` sind die Tabellenzeilen (`<tr>`) mit `role="link"` versehen, um sie als klickbar zu kennzeichnen. Dies bricht die semantische ARIA-Tabellenstruktur (ein `row` darf kein `link` sein). Korrekt wäre die Platzierung des Links in einer Tabellenzelle (`<td>`). Dies wurde bei der Behebung von F-FE-026 in `InvariantDetail.svelte` und `ProtocolList.svelte` übersehen.
**Entscheidung**: `role="link"` und klickbare `<tr>` wurden entfernt. Der Link wurde barrierefrei als echtes HTML `<a>` in der Invarianten-Titel-Spalte implementiert.
**Spec-Lücke**: Keine (HTML/A11y-Fehler).
**Resolved**: `code/frontend/src/components/InvariantList.svelte` (2026-06-18)

## F-FE-029: Fehlender Double-Submit-Schutz auf Einstellungsformularen (Tokens & Einladungen)

**Kontext**: In den Dialogen zur Erstellung von System-Token (`SettingsTokens.svelte`) und Benutzer-Einladungen (`SettingsUsers.svelte`) werden die Absende-Buttons während der laufenden API-Anfragen nicht deaktiviert (`disabled`). Schnelle Mehrfachklicks der Anwender erzeugen somit redundante API-Requests und doppelte Einträge.
**Entscheidung**: In `SettingsTokens.svelte` und `SettingsUsers.svelte` wurde ein reaktiver `loading`-State eingeführt, der während der API-Requests alle Formular-Inputs, Select-Boxen und Buttons deaktiviert und somit Mehrfachabsendungen unterbindet.
**Spec-Lücke**: Keine (UI/UX Robustheit).
**Resolved**: `code/frontend/src/components/SettingsTokens.svelte` & `SettingsUsers.svelte` (2026-06-18)

## F-FE-030: Fehlender Skeleton-Loader/Spinner bei langsamer API-Initialisierung der Listen

**Kontext**: In den Tabellen-Listenansichten (`InvariantList.svelte`, `ProtocolList.svelte`) wird während der Datenbeschaffung vom Server lediglich ein einfacher, statischer `<p>Loading…</p>`-Text gerendert. Das Fehlen von Platzhaltern oder Skeleton-Loadern führt beim Eintreffen der Daten zu plötzlichen, unschönen Layout-Shifts.
**Entscheidung**: In `InvariantList.svelte` und `ProtocolList.svelte` wurde das nackte `<p>Loading...</p>` durch eine CSS-animierte Tabellen-Skeleton-Loader-Struktur ersetzt.
**Spec-Lücke**: Keine (UX Standards).
**Resolved**: `code/frontend/src/components/InvariantList.svelte` & `ProtocolList.svelte` (2026-06-18)

## F-FE-031: Hardcodierte englische Text-Strings in Dialogen zur Benutzer- und Token-Verwaltung

**Kontext**: In `SettingsUsers.svelte` und `SettingsTokens.svelte` sind diverse erklärende Hilfstexte, Buttons und Platzhalter (z. B. "Send this link to...", "Delete token...", "Confirm action") fest als statische englische Strings im Markup hinterlegt, anstatt sie über Lokalisierungsdateien zu laden.
**Entscheidung**: Die statischen UI-Texte und Button-Labels in den Einstellungs-Modul-Templates wurden in ein `t`-Objekt ausgelagert, um eine spätere Lokalisierung (i18n) zu ermöglichen.
**Spec-Lücke**: Keine (i18n Best Practices).
**Resolved**: `code/frontend/src/components/SettingsTokens.svelte` & `SettingsUsers.svelte` (2026-06-18)

## F-FE-032: Fehlender sichtbarer Tastatur-Fokus-Ring für Invarianten-Links

**Kontext**: Die neu eingeführten Invarianten-Links (`.inv-link`) in `InvariantList.svelte` besitzen beim Fokussieren per Tastatur (`Tab`) keinen sichtbaren Standard- oder benutzerdefinierten Fokus-Ring (`outline`). Das erschwert die Navigation für reine Tastaturnutzer erheblich.
**Entscheidung**: Den `.inv-link`-Klassen wurde ein farbiger Focus-Visible-Ring (`outline`) mit passendem Offset hinzugefügt.
**Spec-Lücke**: Keine (WCAG 2.1 Focus Visible).
**Resolved**: `code/frontend/src/components/InvariantList.svelte` (2026-06-18)

## F-FE-033: Unzureichender Kontrast (WCAG AA) bei inaktiven und archivierten Status-Badges

**Kontext**: Die farbliche Gestaltung der Status-Badges für `inactive` und `archived` Invarianten (graue/gedimmte Hintergründe mit weißer bzw. hellgrauer Schrift) erreicht in manchen Themes nicht das geforderte Mindestkontrastverhältnis von 4,5:1 für normalen Text.
**Entscheidung**: In `StatusBadge.svelte` und `SeverityBadge.svelte` wurden für die Status `inactive`/`archived` und niedrige Schweregrade (`low`) kontrastreichere Farbtöne (höhere Helligkeitsunterschiede zwischen Text und Hintergrund) implementiert, um WCAG AA (4.5:1) zu erfüllen.
**Spec-Lücke**: Keine (WCAG AA Kontrast-Konformität).
**Resolved**: `code/frontend/src/components/common/StatusBadge.svelte` & `SeverityBadge.svelte` (2026-06-18)

## F-FE-034: Fehlende HTML-Validierung/Sanitisierung für Dateipfade bei Markdown-Protokoll-Anhängen

**Kontext**: Bei der Anzeige von Protokolldetails werden Dateianhänge mit ihrem URL-Pfad gerendert. Es findet jedoch im Frontend keine Prüfung statt, ob diese URLs potenziell unsichere Protokolle (wie `file:///` auf lokale Hostdateien) ansprechen, was zu Sicherheitswarnungen im Browser führen kann.
**Entscheidung**: In `AttachmentCard.svelte` wird die URL nun vor der Anzeige auf sichere Protokolle validiert. Ist die URL unsicher (z.B. `file://` oder `javascript:`), wird die Datei-Vorschau und der Link blockiert und eine explizite Warnung ausgegeben.
**Spec-Lücke**: Keine (Sicherheit).
**Resolved**: `code/frontend/src/components/common/AttachmentCard.svelte` (2026-06-18)

## F-FE-035: Benutzerrolle wird im Benutzerverzeichnis (UI) nicht angezeigt

**Kontext**: Die Benutzeroberfläche in `SettingsUsers.svelte` listet die registrierten Benutzer auf, zeigt aber nirgendwo deren zugewiesene Rollen (`admin` oder `user`) an, obwohl das API-Ergebnis diese Daten liefert. Dies verhindert, dass Administratoren die Rollenverteilung in der UI nachvollziehen können.
**Entscheidung**: Spalte "Role" in der Benutzertabelle von `SettingsUsers.svelte` ergänzen.
**Spec-Lücke**: Keine.
**Resolved**: `code/frontend/src/components/SettingsUsers.svelte` (2026-06-18)

## F-FE-036: Fehlende Ladeanzeige (Loading Spinner) bei Benutzer-Aktionen in Einstellungen

**Kontext**: In `SettingsUsers.svelte` werden administrative Aktionen wie die Rollenänderung oder das Löschen von Benutzern asynchron durchgeführt. Während die API-Requests laufen, gibt es für den Administrator kein direktes visuelles Feedback (z. B. Spinner oder Deaktivierung der Schaltflächen), was zu mehrfachen Klicks führen kann.
**Entscheidung**: —
**Spec-Lücke**: Keine (UI/UX-Fehler).
**Resolved**: —

## F-FE-037: Layout-Verschiebung (Layout Shift) bei Skeleton-Loadern in Protokollliste

**Kontext**: Der Skeleton-Loader in der Protokollliste (`ProtocolList.svelte`) besitzt andere Spaltenanzahlen und abweichende Zeilenhöhen im Vergleich zu den tatsächlichen geladenen Protokolldaten. Dies erzeugt bei langsamen Netzwerkverbindungen unschöne visuelle Sprünge beim Eintreffen der Daten.
**Entscheidung**: —
**Spec-Lücke**: Keine (UX-Konsistenz).
**Resolved**: —

## F-FE-038: Fehlender Export von System-Audit-Logs (Export Audit Trail)

**Kontext**: Die Audit-Logs sind für die Compliance wichtig. In der Benutzeroberfläche (`SettingsLog.svelte`) fehlt jedoch jegliche Möglichkeit, das Audit-Log zu exportieren (z. B. als PDF, CSV oder HTML), um es externen Auditoren zur Verfügung zu stellen.
**Entscheidung**: Für das Free-MVP ausreichend.
**Spec-Lücke**: Keine.
**Accepted**: Exportfunktion für Audit-Trails (CSV/PDF/HTML-Export) ist ein Premium-Feature. (2026-06-18)

## F-FE-039: Fehlende Lokalisierung (i18n-Sprachumschalter) im Frontend

**Kontext**: Obwohl Lokalisierungsdateien und die API-Sprache Englisch und Deutsch unterstützen sollen, besitzt die Frontend-UI keinen Sprachumschalter, um die Benutzeroberfläche dynamisch zu übersetzen. Sämtliche UI-Texte sind hart auf Englisch codiert.
**Entscheidung**: Für das Free-MVP ausreichend.
**Spec-Lücke**: `spec/cross-cutting/i18n.md`.
**Accepted**: Ein interaktiver, dynamischer Sprachumschalter (Sprachwechsel-Dropdown) inklusive vollständiger Lokalisierungsdateien ist ein Premium-Feature. (2026-06-18)

## F-FE-040: Fehlende Screenreader-Tags (scope="col") in Einstellungs-Tabellen

**Kontext**: Den Tabellenheadern (`<th>`) in den Einstellungsansichten (`SettingsLog.svelte` und `SettingsTokens.svelte`) fehlen die erforderlichen `scope="col"` Attribute. Dies erschwert Screenreader-Nutzern die Orientierung und die Zuordnung von Spalteninhalten zu Tabellenköpfen.
**Entscheidung**: —
**Spec-Lücke**: Keine (A11y/Accessibility-Richtlinien).
**Resolved**: —

## F-FE-041: Zu kleine Touch-Targets für Paginierungs-Buttons

**Kontext**: Die Paginierungs-Buttons (Vorherige/Nächste Seite) in der Invariantenliste (`InvariantList.svelte`) und dem System-Log (`SettingsLog.svelte`) haben eine Klickfläche von unter 44x44px (meist ca. 32x32px), was gegen WCAG 2.1 Richtlinien für Touch-Targets verstößt.
**Entscheidung**: —
**Spec-Lücke**: Keine (A11y/WCAG Target Size).
**Resolved**: —





# KI-Prompt-Vorlagen & Arbeitsabläufe

Die Prompt-Vorlagen von ThenTest führen KI-Assistenten nahtlos durch den Lebenszyklus von Invarianten. Sie befinden sich im Verzeichnis [`prompts/`](../prompts). Eine laufende Instanz stellt sie verbundenen Agenten außerdem als MCP-Prompts bereit (`draft_invariants`, `migrate_testcases`, `reporting_instructions`, `analyze_failures`, `explain_invariant`) sowie über `GET /api/v1/prompts/<name>`.

## Ablauf des KI-gestützten QA-Workflows

Der typische Ablauf teilt sich in fünf Phasen auf:

### 1. Invarianten aus Anforderungen entwerfen
Bei der Planung einer neuen User Story oder beim Review von Anforderungen:
*   👉 Nutzen Sie den **[Story-Review Prompt (engl.)](../prompts/STORY_REVIEW.md)**.
*   **Zweck:** Analysiert Ihre Feature-Beschreibung und schlägt passende Invarianten im JSON-Format vor.

### 2. Migration bestehender Testfälle
Wenn Sie alte Testspezifikationen (wie Excel-Tabellen, manuelle Checklisten oder Cucumber-Dateien) vorliegen haben:
*   👉 Nutzen Sie den **[Migrations-Prompt (engl.)](../prompts/MIGRATION.md)**.
*   **Zweck:** Filtert temporäre Klickpfade heraus und extrahiert die zeitlosen Geschäftsregeln (Invarianten).

### 3. Testergebnisse protokollieren
Wenn ein KI-Agent Testergebnisse an ThenTest meldet:
*   👉 Nutzen Sie den **[Protocol-Reporting Prompt (engl.)](../prompts/PROTOCOL_REPORTING.md)**.
*   **Zweck:** Leitet den Assistenten an, wie er aussagekräftige Markdown-Zusammenfassungen (Erwartung, Realität, Reproduktionspfad und Logdaten) für Ergebnisse mit `failed` und `not-testable` erstellt.

### 4. Fehlerdiagnose (Root-Cause-Analyse)
Wenn eine Invariante verletzt wurde und das System fehlschlägt:
*   👉 Nutzen Sie den **[Fehlerdiagnose-Prompt (engl.)](../prompts/FAILURE_ANALYSIS.md)**.
*   **Zweck:** Hilft dem Entwickler oder der KI, Regressionen einzugrenzen, DB- und Log-Zustände auszuwerten und Code-Korrekturen vorzuschlagen.

### 5. Invarianten erklären
Um technische Assertions für Product Owner oder Business-Analysten verständlich zu machen:
*   👉 Nutzen Sie den **[Invariant-Explanation Prompt (engl.)](../prompts/INVARIANT_EXPLANATION.md)**.
*   **Zweck:** Übersetzt technische Code-Bedingungen in lesbare Geschäfts- und Testbeschreibungen.

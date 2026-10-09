// Spec Linter — validates spec files (### Requirement / #### Scenario structure, INV references).
// Usage (from code/api, which provides tsx): npx tsx ../../scripts/lint-spec.ts <path/to/spec.md>

import { readFileSync } from "fs";
import { basename } from "path";

// --- Types ---

interface Diagnostic {
  level: "error" | "warn";
  file: string;
  line: number;
  message: string;
}

interface Scenario {
  name: string;
  line: number;
  hasGiven: boolean;
  hasWhen: boolean;
  hasThen: boolean;
  invRefs: string[];
}

interface Requirement {
  name: string;
  line: number;
  scenarios: Scenario[];
}

// --- Config ---

const ALLOWED_STATUS = ["pending", "active", "inactive", "archived"];
// Optionaler Bullet-Dash davor: fängt sowohl "- **INV-X-001** — ..." (System-Constraints-Stil)
// als auch "**REQ-X-001** Prose-Satz..." (Requirements-Prose-Stil) als Definition.
const INV_DEF_PATTERN = /^\s*(?:-\s*)?\*\*([A-Z]+-[A-Z]+-\d+)\*\*/;
const INV_REF_PATTERN = /\(([A-Z]+-[A-Z]+-\d+)\)/g;
const REQUIREMENT_PATTERN = /^###\s+Requirement:\s+(.+)/;
const SCENARIO_PATTERN = /^####\s+Scenario:\s+(.+)/;
const GIVEN_PATTERN = /^-\s+GIVEN\b/;
const WHEN_PATTERN = /^-\s+WHEN\b/;
const THEN_PATTERN = /^-\s+(THEN|AND)\b/;
const STATUS_VALUE_PATTERN = /`(status|"status"):\s*"([^"]+)"`|status\s+`([^`]+)`|status\s+is\s+`([^`]+)`|status\s+"([^"]+)"/gi;

// --- Linting ---

interface LintResult {
  diagnostics: Diagnostic[];
  definedInvs: Set<string>;
  referencedInvs: Set<string>;
  defLocations: Map<string, number[]>;
}

function lintFile(filePath: string): LintResult {
  const content = readFileSync(filePath, "utf-8");
  const lines = content.split("\n");
  const diagnostics: Diagnostic[] = [];

  // Detect UI mode: if file contains "## Component Structure", requirements without scenarios are warnings
  const isUiSpec = content.includes("## Component Structure");

  const definedInvs = new Set<string>();
  const referencedInvs = new Set<string>();
  const defLocations = new Map<string, number[]>();
  const requirements: Requirement[] = [];

  let currentReq: Requirement | null = null;
  let currentScenario: Scenario | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    // Collect INV definitions
    const invDef = line.match(INV_DEF_PATTERN);
    if (invDef) {
      definedInvs.add(invDef[1]);
      const locs = defLocations.get(invDef[1]) ?? [];
      locs.push(lineNum);
      defLocations.set(invDef[1], locs);
    }

    // Collect INV references in scenarios
    const invRefs = [...line.matchAll(INV_REF_PATTERN)];
    for (const ref of invRefs) {
      referencedInvs.add(ref[1]);
      if (currentScenario) {
        currentScenario.invRefs.push(ref[1]);
      }
    }

    // Track requirements
    const reqMatch = line.match(REQUIREMENT_PATTERN);
    if (reqMatch) {
      currentReq = { name: reqMatch[1], line: lineNum, scenarios: [] };
      requirements.push(currentReq);
      currentScenario = null;
      continue;
    }

    // Track scenarios
    const scenarioMatch = line.match(SCENARIO_PATTERN);
    if (scenarioMatch) {
      currentScenario = {
        name: scenarioMatch[1],
        line: lineNum,
        hasGiven: false,
        hasWhen: false,
        hasThen: false,
        invRefs: [],
      };
      if (currentReq) {
        currentReq.scenarios.push(currentScenario);
      } else {
        diagnostics.push({
          level: "error",
          file: filePath,
          line: lineNum,
          message: `Scenario "${scenarioMatch[1]}" outside of a Requirement`,
        });
      }

      // Check for INV ref in scenario title
      for (const ref of invRefs) {
        currentScenario.invRefs.push(ref[1]);
      }
      continue;
    }

    // Track GIVEN/WHEN/THEN within scenarios
    if (currentScenario) {
      const trimmed = line.trim();
      if (GIVEN_PATTERN.test(trimmed)) currentScenario.hasGiven = true;
      if (WHEN_PATTERN.test(trimmed)) currentScenario.hasWhen = true;
      if (THEN_PATTERN.test(trimmed)) currentScenario.hasThen = true;
    }

    // Check status values
    let statusMatch;
    const statusRegex = new RegExp(STATUS_VALUE_PATTERN.source, "gi");
    while ((statusMatch = statusRegex.exec(line)) !== null) {
      const value = statusMatch[2] || statusMatch[3] || statusMatch[4] || statusMatch[5];
      if (value && !ALLOWED_STATUS.includes(value)) {
        diagnostics.push({
          level: "warn",
          file: filePath,
          line: lineNum,
          message: `Status value "${value}" not in allowed set [${ALLOWED_STATUS.join(", ")}]`,
        });
      }
    }
  }

  // Check: every requirement has at least one scenario
  for (const req of requirements) {
    if (req.scenarios.length === 0) {
      diagnostics.push({
        level: isUiSpec ? "warn" : "error",
        file: filePath,
        line: req.line,
        message: `Requirement "${req.name}" has no scenarios${isUiSpec ? " (UI spec — may be declarative)" : ""}`,
      });
    }
  }

  // Check: every scenario has GIVEN/WHEN/THEN
  for (const req of requirements) {
    for (const sc of req.scenarios) {
      if (!sc.hasGiven) {
        diagnostics.push({
          level: "warn",
          file: filePath,
          line: sc.line,
          message: `Scenario "${sc.name}" missing GIVEN clause`,
        });
      }
      if (!sc.hasWhen) {
        diagnostics.push({
          level: "error",
          file: filePath,
          line: sc.line,
          message: `Scenario "${sc.name}" missing WHEN clause`,
        });
      }
      if (!sc.hasThen) {
        diagnostics.push({
          level: "error",
          file: filePath,
          line: sc.line,
          message: `Scenario "${sc.name}" missing THEN clause`,
        });
      }
    }
  }

  // Check: every defined INV is referenced in at least one scenario.
  // REQ-IDs are exempt — the declarative UI-spec style (settings-ui.md, protocol-logging-ui.md,
  // auth-ui.md, compliance.md, …) defines REQ-<ID> as a standalone MUSS-statement with no
  // GIVEN/WHEN/THEN scenario at all; only the System-Constraints INV-table style makes the
  // "shows up in a scenario" promise.
  for (const inv of definedInvs) {
    if (!inv.startsWith("INV-")) continue;
    if (!referencedInvs.has(inv)) {
      diagnostics.push({
        level: "error",
        file: filePath,
        line: 1,
        message: `${inv} defined but never referenced in any scenario`,
      });
    }
  }

  // Cross-file resolution (across all files passed in this invocation) happens in main().
  // Here we only flag same-file references that stay unresolved after that pass.

  return { diagnostics, definedInvs, referencedInvs, defLocations };
}

// --- Main ---

const files = process.argv.slice(2);

if (files.length === 0) {
  console.error("Usage: npx tsx openspec-poc/lint-spec.ts <spec-files...>");
  process.exit(1);
}

let totalErrors = 0;
let totalWarns = 0;

// Pass 1: lint each file, keep per-file results for the cross-file reconciliation below.
const perFile = files.map((file) => ({ file, result: lintFile(file) }));

// Cross-file INV/REQ resolution: an ID referenced in file A and defined in file B is fine —
// only flag references that resolve nowhere in the whole batch (real gap, not a file boundary).
const allDefined = new Set<string>();
for (const { result } of perFile) {
  for (const inv of result.definedInvs) allDefined.add(inv);
}

// ID-uniqueness across the whole batch: the same ID assigned to two unrelated invariants
// (in the same file or across files) is a real collision, not a file-boundary artifact — this
// is the one check that only makes sense with the full spec tree passed in one invocation, since
// a partial batch could never rule a collision in or out anyway.
const globalDefSites = new Map<string, Array<{ file: string; line: number }>>();
for (const { file, result } of perFile) {
  for (const [id, lines] of result.defLocations) {
    const sites = globalDefSites.get(id) ?? [];
    for (const line of lines) sites.push({ file, line });
    globalDefSites.set(id, sites);
  }
}
const collidingIds = new Map(
  [...globalDefSites.entries()].filter(([, sites]) => sites.length > 1),
);

for (const { file, result } of perFile) {
  const diagnostics = [...result.diagnostics];
  for (const [id, sites] of collidingIds) {
    const ownSites = sites.filter((s) => s.file === file);
    if (ownSites.length === 0) continue;
    const others = sites.filter((s) => s.file !== file || s.line !== ownSites[0].line);
    const otherDesc = others.map((s) => `${s.file}:${s.line}`).join(", ");
    for (const site of ownSites) {
      diagnostics.push({
        level: "error",
        file,
        line: site.line,
        message: `${id} is also defined at ${otherDesc || "another location"} — an ID must map to exactly one invariant`,
      });
    }
  }
  for (const inv of result.referencedInvs) {
    if (result.definedInvs.has(inv)) continue; // resolved in the same file already
    if (allDefined.has(inv)) continue; // resolved elsewhere in this batch — not a diagnostic at all
    // Stays a warning, not an error: this run may only have seen a partial file set (e.g. the
    // single-file /spec-draft workflow), so "not found here" isn't proof it's dangling everywhere.
    diagnostics.push({
      level: "warn",
      file,
      line: 1,
      message: `${inv} referenced but not defined in any file passed to this run (cross-file reference, or truly dangling — run against the full spec tree to tell which)`,
    });
  }

  if (diagnostics.length === 0) {
    console.log(`✓ ${basename(file)} — no issues`);
    continue;
  }

  console.log(`\n${file}`);
  for (const d of diagnostics) {
    const icon = d.level === "error" ? "✗" : "⚠";
    console.log(`  ${icon} L${d.line}: ${d.message}`);
    if (d.level === "error") totalErrors++;
    else totalWarns++;
  }
}

console.log(`\n${totalErrors} error(s), ${totalWarns} warning(s)`);
process.exit(totalErrors > 0 ? 1 : 0);

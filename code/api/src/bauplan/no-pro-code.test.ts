import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * INV-GATE-006 (licensing.md, PR-106) — `main` (Free) enthält keinen Lizenz-, Gate- oder
 * Pro-Upsell-Code. Pro wird separat gebaut (Trennmodell B); seine Spec lebt nur in `*.ee.md`.
 * Bidirektional geprüft (INV-TEST-001): ein Fund ohne Eintrag ist rot, ein Listeneintrag
 * ohne passenden Fund ebenfalls (tote Ausnahme).
 */

const API_ROOT = path.resolve(import.meta.dirname, "..", "..");
const FRONTEND_ROOT = path.resolve(API_ROOT, "..", "frontend");

interface ProCodeRule {
  id: string;
  pattern: RegExp;
}

const RULES: ProCodeRule[] = [
  {
    // Lizenzprüfung: Public-Key-Import und die Bausteine eines Lizenz-Services. Session-JWTs
    // (HS256 mit JWT_SECRET) nutzen nichts davon.
    id: "license-validation",
    pattern:
      /\b(importSPKI|importPKCS8|EMBEDDED_PUBLIC_KEY\w*|LICENSE_FILE_PATH|getLicenseStatus|verifyLicenseJwt)\b/,
  },
  {
    id: "pro-routes",
    pattern:
      /["'`]\/(api\/v1\/license|settings\/license|api\/v1\/admin\/system-log|settings\/log)\b/,
  },
  {
    id: "upsell-ui",
    pattern: /upgrade to pro|billing@|€\s*\/\s*year/i,
  },
];

interface AllowedProCode {
  path: string;
  rule: string;
  reason: string;
  since: string;
}

const ALLOWED_PRO_CODE: AllowedProCode[] = [];

function walk(dir: string, exclude: RegExp[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (exclude.some((re) => re.test(full))) continue;
    if (entry.isDirectory()) {
      out.push(...walk(full, exclude));
    } else if (/\.(ts|svelte)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function findProCode(root: string, prefix: string, exclude: RegExp[]): string[] {
  const hits: string[] = [];
  for (const file of walk(root, exclude)) {
    const content = fs.readFileSync(file, "utf-8");
    for (const rule of RULES) {
      if (rule.pattern.test(content)) {
        hits.push(`${prefix}${path.relative(path.dirname(root), file)}#${rule.id}`);
      }
    }
  }
  return hits;
}

describe("Bauplan: kein Pro-Code auf main (INV-GATE-006, INV-TEST-001)", () => {
  // Tests zählen mit: ein Lizenz-Test ist ebenso Pro-Code wie der Service, den er prüft.
  const allHits = [
    ...findProCode(path.join(API_ROOT, "src"), "code/api/", [
      /\/src\/bauplan\//, // dieser Testordner enthält die Suchmuster selbst
    ]),
    ...findProCode(path.join(FRONTEND_ROOT, "src"), "code/frontend/", []),
    ...findProCode(path.join(FRONTEND_ROOT, "e2e"), "code/frontend/", []),
  ];

  it("jeder Fund von Lizenz-/Gate-/Upsell-Code steht auf der Ausnahmeliste", () => {
    const allowed = new Set(ALLOWED_PRO_CODE.map((a) => `${a.path}#${a.rule}`));
    const unlisted = allHits.filter((h) => !allowed.has(h));
    expect(
      unlisted,
      `Pro-Code auf main ohne Eintrag in ALLOWED_PRO_CODE (gehört in den Pro-Build): ${unlisted.join(", ")}`,
    ).toEqual([]);
  });

  it("jeder Ausnahmelisten-Eintrag hat einen passenden Fund (keine toten Einträge)", () => {
    const found = new Set(allHits);
    const dead = ALLOWED_PRO_CODE.filter((a) => !found.has(`${a.path}#${a.rule}`));
    expect(
      dead.map((a) => `${a.path}#${a.rule}`),
      "Ausnahmelisten-Einträge ohne Fund (vermutlich entfernt, Eintrag aufräumen)",
    ).toEqual([]);
  });

  it("jeder Ausnahmelisten-Eintrag hat eine nicht-leere Begründung und ein Datum", () => {
    for (const a of ALLOWED_PRO_CODE) {
      expect(a.reason.length, `${a.path} hat keine Begründung`).toBeGreaterThan(10);
      expect(a.since, `${a.path} hat kein Datum`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("die Suchmuster greifen (Selbsttest gegen bekannten Pro-Code)", () => {
    const sample = [
      'const { payload } = await jwtVerify(token, await importSPKI(pem, "EdDSA"));',
      'app.route("/api/v1/license", licenseRoutes);',
      "Upgrade to Pro (4,800 € / year)",
    ];
    for (const [i, rule] of RULES.entries()) {
      expect(rule.pattern.test(sample[i]), `Regel ${rule.id} erkennt ihr Beispiel nicht`).toBe(
        true,
      );
    }
  });
});

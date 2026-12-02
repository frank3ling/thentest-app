import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * INV-GATE-006 (licensing.md, PR-106) — `main` (Free) contains no license, gate or
 * Pro upsell code. Pro is built separately (separation model B); its spec lives only in `*.ee.md`.
 * Checked in both directions (INV-TEST-001): a hit without an entry is red, and so is a list
 * entry without a matching hit (dead exception).
 */

const API_ROOT = path.resolve(import.meta.dirname, "..", "..");
const FRONTEND_ROOT = path.resolve(API_ROOT, "..", "frontend");

interface ProCodeRule {
  id: string;
  pattern: RegExp;
}

const RULES: ProCodeRule[] = [
  {
    // License check: public key import and the building blocks of a license service. Session JWTs
    // (HS256 with JWT_SECRET) use none of these.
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

describe("Blueprint: no Pro code on main (INV-GATE-006, INV-TEST-001)", () => {
  // Tests count too: a license test is Pro code just like the service it tests.
  const allHits = [
    ...findProCode(path.join(API_ROOT, "src"), "code/api/", [
      /\/src\/bauplan\//, // this test folder contains the search patterns themselves
    ]),
    ...findProCode(path.join(FRONTEND_ROOT, "src"), "code/frontend/", []),
    ...findProCode(path.join(FRONTEND_ROOT, "e2e"), "code/frontend/", []),
  ];

  it("every hit of license/gate/upsell code is on the exception list", () => {
    const allowed = new Set(ALLOWED_PRO_CODE.map((a) => `${a.path}#${a.rule}`));
    const unlisted = allHits.filter((h) => !allowed.has(h));
    expect(
      unlisted,
      `Pro code on main without an entry in ALLOWED_PRO_CODE (belongs in the Pro build): ${unlisted.join(", ")}`,
    ).toEqual([]);
  });

  it("every exception list entry has a matching hit (no dead entries)", () => {
    const found = new Set(allHits);
    const dead = ALLOWED_PRO_CODE.filter((a) => !found.has(`${a.path}#${a.rule}`));
    expect(
      dead.map((a) => `${a.path}#${a.rule}`),
      "Exception list entries without a hit (probably removed; clean up the entry)",
    ).toEqual([]);
  });

  it("every exception list entry has a non-empty reason and a date", () => {
    for (const a of ALLOWED_PRO_CODE) {
      expect(a.reason.length, `${a.path} has no reason`).toBeGreaterThan(10);
      expect(a.since, `${a.path} has no date`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("the search patterns match (self-test against known Pro code)", () => {
    const sample = [
      'const { payload } = await jwtVerify(token, await importSPKI(pem, "EdDSA"));',
      'app.route("/api/v1/license", licenseRoutes);',
      "Upgrade to Pro (4,800 € / year)",
    ];
    for (const [i, rule] of RULES.entries()) {
      expect(rule.pattern.test(sample[i]), `Rule ${rule.id} does not match its example`).toBe(true);
    }
  });
});

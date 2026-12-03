import { defineConfig, configDefaults } from "vitest/config";
import base from "./vitest.config";

// Vitest config for Stryker only (stryker.config.mjs). Replaces, not merges, the base setup:
// - a fresh database per test file (stryker/setup.ts), see stryker/global-setup.ts for why;
// - excludes tests that read files outside the code/api/ sandbox copy (../../prompts/,
//   ../../openapi.json, ../../frontend/package.json) — the modules they cover (prompts.ts,
//   openapi.ts) are not mutated; protocol-reporting.test.ts (PR-126) and project-label.test.ts
//   check prompt content only; version.test.ts checks release metadata only (F-API-198).
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    setupFiles: ["stryker/setup.ts"],
    globalSetup: ["stryker/global-setup.ts"],
    exclude: [
      ...configDefaults.exclude,
      "src/routes/prompts.test.ts",
      "src/prompts/protocol-reporting.test.ts",
      "src/prompts/project-label.test.ts",
      "src/openapi.test.ts",
      "src/version.test.ts",
    ],
    coverage: { enabled: false },
  },
});

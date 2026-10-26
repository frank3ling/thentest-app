import { defineConfig, configDefaults } from "vitest/config";
import base from "./vitest.config";

// Vitest config for Stryker only (stryker.config.mjs). Replaces, not merges, the base setup:
// - a fresh database per test file (stryker/setup.ts), see stryker/global-setup.ts for why;
// - excludes tests that read files outside the code/api/ sandbox copy (../../prompts/,
//   ../../openapi.json) — the modules they cover (prompts.ts, openapi.ts) are not mutated.
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    setupFiles: ["stryker/setup.ts"],
    globalSetup: ["stryker/global-setup.ts"],
    exclude: [...configDefaults.exclude, "src/routes/prompts.test.ts", "src/openapi.test.ts"],
    coverage: { enabled: false },
  },
});

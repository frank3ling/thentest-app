// Mutation testing (teststrategie.md § "Mutation Testing") — manual run, not part of `check` or CI.
// The mutation score is a measurement, not a target; surviving mutants become findings.
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: "vitest",
  vitest: {
    configFile: "vitest.stryker.config.ts",
  },
  mutate: [
    "src/services/invariant.service.ts",
    "src/middleware/auth.middleware.ts",
    "src/services/auth.service.ts",
  ],
  reporters: ["clear-text", "progress", "html", "json"],
  htmlReporter: { fileName: "reports/mutation/mutation.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  // Tests share one SQLite file per sandbox and run sequentially (fileParallelism: false).
  concurrency: 2,
  timeoutMS: 30000,
  tempDirName: ".stryker-tmp",
  ignorePatterns: ["data", "reports", "dist"],
};

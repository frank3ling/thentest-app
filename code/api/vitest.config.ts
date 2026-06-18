import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: false,
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"],
    setupFiles: ["src/__tests__/setup.ts"],
    globalSetup: ["src/__tests__/global-setup.ts"],
    fileParallelism: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: [
        "src/__tests__/**",
        "src/index.ts",
        // MCP tools are verified via invariants (blackbox/LLM-agent), not unit tests
        "src/mcp.ts",
        "src/routes/mcp.ts",
        // Bootstrap is one-shot startup code — tested manually on fresh deploy
        "src/auth.ts",
        // OpenAPI spec definition — no logic, just schema declarations
        "src/openapi.ts",
        // Seed and migration scripts
        "src/seed*.ts",
        "src/seed-dev.ts",
      ],
      reporter: ["text", "text-summary"],
      thresholds: {
        lines: 80,
        branches: 80,
      },
    },
  },
});

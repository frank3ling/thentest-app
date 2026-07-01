import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: false,
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["src/test-setup.ts"],
    globalSetup: ["src/test-global-setup.ts"],
    fileParallelism: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: [
        "src/test-setup.ts",
        "src/test-global-setup.ts",
        "src/**/*.test.ts",
        "src/index.ts",
        // MCP tools are verified via invariants (blackbox/LLM-agent), not unit tests
        "src/mcp/**",
        "src/routes/mcp.ts",
        // Bootstrap is one-shot startup code — tested manually on fresh deploy
        "src/services/bootstrap.service.ts",
        // JWT secret management — filesystem I/O, tested manually
        "src/services/jwt.service.ts",
        // OpenAPI spec definition — no logic, just schema declarations
        "src/openapi.ts",
        // Seed and migration scripts
        "src/persistence/seeds/**",
      ],
      reporter: ["text", "text-summary"],
      thresholds: {
        lines: 80,
        branches: 80,
      },
    },
  },
});

import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      // INV-TEST-010: report hard-to-follow functions (warning only, findings go to FINDINGS.md)
      complexity: ["warn", 10],
      "max-depth": ["warn", 4],
    },
  },
  {
    // Seeds are one-shot data scripts, not product code (same exception as INV-TEST-007)
    files: ["src/persistence/seeds/**"],
    rules: {
      complexity: "off",
      "max-depth": "off",
    },
  },
  {
    ignores: ["dist/"],
  }
);

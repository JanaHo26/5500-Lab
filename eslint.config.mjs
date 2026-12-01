// @ts-check
import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import pluginSecurity from "eslint-plugin-security";

// backend only: client/ has its own linter setup
export default tseslint.config(
  {
    ignores: [
      "dist/",
      "coverage/",
      "client/",
      "node_modules/",
      "playwright-report/",
      "test-results/",
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  // OWASP-style checks: unsafe regex, eval, child_process, fs paths, timing
  // attacks, object injection, etc. (Lab 10)
  pluginSecurity.configs.recommended,
  {
    rules: {
      // AGENTS.md: never use `any`
      "@typescript-eslint/no-explicit-any": "error",
      // a leading underscore marks a parameter Express needs but we don't use
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  }
);

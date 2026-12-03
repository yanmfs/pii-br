import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "node_modules"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    rules: {
      "no-console": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    // Everything but the command line runs in browsers too.
    files: ["src/**/*.ts"],
    ignores: ["src/cli.ts", "src/bin.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: ["node:*"] }] },
  },
  {
    files: ["src/cli.ts", "src/bin.ts", "tests/**/*.ts", "*.js"],
    languageOptions: { globals: globals.node },
  },
);

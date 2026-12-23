import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Deployment utilities intentionally run as CommonJS on the host.
    files: ["scripts/**/*.cjs", "scripts/test-meta-api.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", {
        argsIgnorePattern: "^_",
        ignoreRestSiblings: true,
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "storage/browser-checks/**",
    "next-env.d.ts",
    // Historical Google Apps Script/source-of-truth artifacts, not application modules.
    "reference/**",
  ]),
]);

export default eslintConfig;

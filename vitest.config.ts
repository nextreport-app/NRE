import { configDefaults, defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    // These use node:test and run separately from Vitest.
    // Importing them into Vitest executes them outside its suite lifecycle.
    exclude: [...configDefaults.exclude, "scripts/agents/**/*.test.mjs", "scripts/*.test.mjs", "scripts/deploy/tests/**"],
  },
});

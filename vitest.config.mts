import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/empty.ts"),
    },
  },
  // tsconfig keeps JSX as-is for Next; tests (email templates) need it compiled.
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // The on-disk module cache goes stale after `next build` and every suite then
    // fails before running. The suite is fast enough not to need it.
    fsModuleCache: false,
  },
});

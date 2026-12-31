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
    // 8 files each start an embedded Postgres. With more at once a PC with 8 GB swaps, and tests time out.
    maxWorkers: 4,
    // Starting those databases together can take more than the default 10 seconds.
    hookTimeout: 60_000,
    // Tests that load whole pages take over 5 seconds, the default, when the computer is busy.
    testTimeout: 30_000,
    // The on-disk module cache goes stale after `next build` and every suite then
    // fails before running. The suite is fast enough not to need it.
    fsModuleCache: false,
  },
});

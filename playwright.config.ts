import { defineConfig, devices } from "@playwright/test";
import { APP } from "./e2e/settings";

/** npm run e2e, after npm run build:ci. */
export default defineConfig({
  testDir: "e2e",
  outputDir: ".data/e2e",
  fullyParallel: true,
  // Embedded Postgres answers one query at a time, so more would only wait for it.
  workers: 2,
  // A test that passes only the second time is broken.
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: APP, trace: "retain-on-failure", ...(process.env.CI ? {} : { channel: process.platform === "win32" ? "msedge" : undefined }) },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: !process.env.CI && process.platform === "win32" ? "msedge" : undefined } },
    { name: "phone", use: { viewport: { width: 375, height: 740 }, hasTouch: true }, testMatch: /(sign-up|jobs)\.spec\.ts/ },
  ],
  webServer: { command: "npx tsx e2e/server.ts", url: `${APP}/api/health`, timeout: 90_000, reuseExistingServer: false },
});

import { defineConfig, devices } from "@playwright/test";

/**
 * The e2e suite runs against a real build with a throwaway data directory, so
 * it exercises the first-run path — migrations, the setup wizard, the demo
 * seed — exactly as a new self-hoster would hit it.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3210",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run build && npm start -- --port 3210",
        url: "http://127.0.0.1:3210/admin/setup",
        reuseExistingServer: false,
        timeout: 180_000,
        env: { DATA_DIR: "./.e2e-data", PORT: "3210" },
      },
});

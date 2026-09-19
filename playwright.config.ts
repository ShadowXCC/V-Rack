import { defineConfig, devices } from "@playwright/test";

/**
 * The e2e suite runs against a real build with a throwaway data directory, so
 * it exercises the first-run path — migrations, the setup wizard, the demo
 * seed — exactly as a new self-hoster would hit it.
 *
 * A second server runs `next dev` alongside it, for the handful of checks that
 * only mean anything in development: Strict Mode and React's warnings about
 * impure renders are compiled out of a production build, so a bug like
 * committing a drag from inside a state updater leaves no trace there. Those
 * specs are named `*.dev.spec.ts`. It gets a data directory and a build
 * directory of its own, so it neither shares a SQLite file with the production
 * server nor fights a `npm run dev` someone already has open.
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
  projects: [
    {
      name: "chromium",
      testIgnore: /\.dev\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "dev",
      testMatch: /\.dev\.spec\.ts$/,
      use: {
        ...devices["Desktop Chrome"],
        // localhost, not 127.0.0.1: the dev server treats the numeric host as a
        // cross-origin caller and blocks its own HMR and stack-frame endpoints.
        baseURL: process.env.E2E_DEV_BASE_URL ?? "http://localhost:3211",
      },
    },
  ],
  // Each server is skipped only by its own base-URL variable, so pointing one
  // at something already running does not silently take the other down with it.
  webServer: [
    ...(process.env.E2E_BASE_URL
      ? []
      : [
          {
            command: "npm run build && npm start -- --port 3210",
            url: "http://127.0.0.1:3210/admin/setup",
            reuseExistingServer: false,
            timeout: 180_000,
            env: { DATA_DIR: "./.e2e-data", PORT: "3210" },
          },
        ]),
    ...(process.env.E2E_DEV_BASE_URL
      ? []
      : [
          {
            command: "npm run dev -- --port 3211",
            url: "http://127.0.0.1:3211/admin/setup",
            reuseExistingServer: false,
            timeout: 180_000,
            env: {
              DATA_DIR: "./.e2e-dev-data",
              NEXT_DIST_DIR: ".next-e2e",
              PORT: "3211",
            },
          },
        ]),
  ],
});

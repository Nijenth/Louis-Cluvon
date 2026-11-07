import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

// Set only by run.ts after it creates a disposable database. Refusing
// here stops `npx playwright test` from starting an API on your dev data.
const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl || !/\/lc_test_[0-9a-f]{16}\?/.test(databaseUrl)) {
  throw new Error(
    "Run the browser tests with `npm test` in e2e/. It creates a disposable database first.",
  );
}

const API_PORT = 3101;
const STOREFRONT_PORT = 5174;
const STOREFRONT_ORIGIN = `http://127.0.0.1:${STOREFRONT_PORT}`;

const backendDirectory = fileURLToPath(new URL("../backend/", import.meta.url));
const frontendDirectory = fileURLToPath(new URL("../frontend/", import.meta.url));

export default defineConfig({
  testDir: "./tests",
  // Tests share one database; run them one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: STOREFRONT_ORIGIN,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      name: "api",
      command: "node --import tsx src/server.ts",
      cwd: backendDirectory,
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      // Never attach to a server you already have running.
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        // Checkout (pending orders without payment) is only enabled in
        // development. This API serves the disposable database only.
        NODE_ENV: "development",
        PORT: String(API_PORT),
        STOREFRONT_ORIGIN,
        DATABASE_URL: databaseUrl,
        // Make sure backend/.env is never loaded.
        DOTENV_CONFIG_PATH: fileURLToPath(new URL("./.no-env-file", import.meta.url)),
        DOTENV_CONFIG_QUIET: "true",
      },
    },
    {
      name: "storefront",
      command: `npx vite --host 127.0.0.1 --port ${STOREFRONT_PORT} --strictPort`,
      cwd: frontendDirectory,
      url: STOREFRONT_ORIGIN,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        LC_API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}`,
      },
    },
  ],
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  // Never load backend/.env into tests. See docs/adr/0001.
  envDir: false,
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          // Opt in only tests reviewed to run without a server or database.
          include: [
            "tests/environment.test.ts",
            "tests/stripeConfig.test.ts",
            "tests/integrationSafety.test.ts",
            "tests/windowsFilesystem.test.ts",
            "tests/dedicatedTarget.test.ts",
          ],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          // Starts a disposable PostgreSQL container (requires Docker).
          globalSetup: ["tests/integration/globalSetup.ts"],
          setupFiles: ["tests/integration/setup.ts"],
          // Files share one database and reset it, so run them in order.
          fileParallelism: false,
          testTimeout: 30_000,
          // The first run may need to download the PostgreSQL image.
          hookTimeout: 180_000,
        },
      },
    ],
  },
});

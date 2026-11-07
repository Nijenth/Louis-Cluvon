import { defineConfig } from "vitest/config";

export default defineConfig({
  envDir: false,
  test: {
    // Opt in only tests reviewed to run without a server or database.
    include: ["tests/environment.test.ts", "tests/integrationSafety.test.ts", "tests/windowsFilesystem.test.ts", "tests/dedicatedTarget.test.ts"],
  },
});

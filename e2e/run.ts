/**
 * FILE: e2e/run.ts
 * PURPOSE: Run the browser smoke tests against a disposable stack.
 *
 *   1. Start a fresh PostgreSQL container and import the catalog
 *      (backend/tests/e2e/startDatabase.ts).
 *   2. Run Playwright, which starts its own API (port 3101) and
 *      storefront (port 5174) pointed at that database.
 *   3. Remove the container, whatever the result.
 *
 * Your development database and running dev servers are never used.
 * Extra arguments are passed to Playwright, e.g. `npm test -- --headed`.
 */

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { startE2eDatabase } from "../backend/tests/e2e/startDatabase.js";

const playwrightCli = fileURLToPath(
  new URL("./node_modules/@playwright/test/cli.js", import.meta.url),
);

const { database, stop } = await startE2eDatabase();

let exitCode = 1;
try {
  exitCode = await new Promise<number>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [playwrightCli, "test", ...process.argv.slice(2)],
      {
        stdio: "inherit",
        cwd: fileURLToPath(new URL(".", import.meta.url)),
        env: { ...process.env, E2E_DATABASE_URL: database.uri },
      },
    );
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
} finally {
  await stop();
}

process.exit(exitCode);

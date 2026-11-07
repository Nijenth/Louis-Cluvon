/*
 * ============================================================
 * LOUIS CLUVON — BACKEND SERVER ENTRY POINT
 * File: backend/src/server.ts
 * ============================================================
 *
 * PURPOSE:
 * 1. Load backend/.env (this is the only application module
 *    that does; see docs/adr/0001).
 * 2. Validate the runtime environment.
 * 3. Start listening for HTTP requests.
 * 4. Start the development reservation cleanup scheduler.
 *
 * The routes and middleware live in src/app.ts.
 * ============================================================
 */

// ============================================================
// SECTION 1: LOAD ENVIRONMENT FIRST
//
// ES modules evaluate imports in order, so this runs before
// any module below reads process.env. Existing environment
// variables (for example from a hosting platform) win.
// ============================================================

import "dotenv/config";

import { runtimeEnvironment } from "./runtimeEnvironment.js";
import { createApp } from "./app.js";
import { startReservationCleanupScheduler }
  from "./checkout/startReservationCleanupScheduler.js";

// ============================================================
// SECTION 2: START SERVER AND RESERVATION SCHEDULER
// ============================================================

const app = createApp();

app.listen(runtimeEnvironment.port, () => {
  console.log(`Louis Cluvon API running on port ${runtimeEnvironment.port}`);

  // The scheduler only runs in development. Production needs a
  // separate scheduled job before launch.
  startReservationCleanupScheduler();
});

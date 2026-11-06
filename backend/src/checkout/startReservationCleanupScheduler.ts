
/**
 * ============================================================
 * LOUIS CLUVON — RESERVATION CLEANUP SCHEDULER
 *
 * File:
 * backend/src/checkout/startReservationCleanupScheduler.ts
 *
 * PURPOSE:
 * Automatically check for expired unpaid orders while
 * the development backend is running.
 *
 * SAFETY:
 * - Run at most one cleanup operation per server process.
 * - Handle cleanup errors without crashing the server.
 * - Disable this development scheduler in production.
 *
 * IMPORTANT:
 * Production will need a separately managed scheduled worker.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORT CLEANUP SERVICE
// ============================================================

import { runtimeEnvironment } from "../runtimeEnvironment.js";
import { releaseExpiredReservations }
    from "./releaseExpiredReservations.js";

// ============================================================
// SECTION 2: SCHEDULER CONFIGURATION
// ============================================================

// Run once every 60 seconds.
const CLEANUP_INTERVAL_MS = 60_000;

// Prevent overlapping cleanup executions.
let cleanupRunning = false;

// Prevent accidentally starting multiple intervals.
let cleanupTimer: NodeJS.Timeout | null = null;

// ============================================================
// SECTION 3: START THE RESERVATION CLEANUP SCHEDULER
// ============================================================

export function startReservationCleanupScheduler(): void {

    // ----------------------------------------------------------
    // SECTION 3.1: DISABLE IN PRODUCTION AND TEST ENVIRONMENTS
    //
    // This is a development scheduler.
    // Production will use a separately managed worker.
    // ----------------------------------------------------------

    if (!runtimeEnvironment.developmentFeaturesEnabled) {
        return;
    }

    // ----------------------------------------------------------
    // SECTION 3.2: PREVENT DUPLICATE SCHEDULERS
    // ----------------------------------------------------------

    if (cleanupTimer !== null) {
        return;
    }

    // ----------------------------------------------------------
    // SECTION 3.3: CREATE THE REPEATING INTERVAL
    // ----------------------------------------------------------

    cleanupTimer = setInterval(() => {

        // --------------------------------------------------------
        // SECTION 3.4: SKIP IF PREVIOUS CLEANUP IS STILL RUNNING
        // --------------------------------------------------------

        if (cleanupRunning) {
            return;
        }

        cleanupRunning = true;

        // --------------------------------------------------------
        // SECTION 3.5: EXECUTE DATABASE CLEANUP
        //
        // The service handles:
        // - Finding expired PENDING_PAYMENT orders.
        // - Releasing reserved inventory.
        // - Changing order status to CANCELLED.
        // - Committing or rolling back database changes.
        // --------------------------------------------------------

        void releaseExpiredReservations()
            .then((cancelledCount) => {

                // Only log when an order was actually cancelled.
                if (cancelledCount > 0) {
                    console.log(
                        `Reservation cleanup cancelled ${cancelledCount} expired order(s).`,
                    );
                }
            })
            .catch((error: unknown) => {

                // ----------------------------------------------------
                // SECTION 3.6: HANDLE CLEANUP ERRORS
                //
                // Log the failure. Do not crash the Express server.
                // A later scheduled run can attempt cleanup again.
                // ----------------------------------------------------

                console.error(
                    "Reservation cleanup failed:",
                    error,
                );
            })
            .finally(() => {

                // ----------------------------------------------------
                // SECTION 3.7: ALLOW THE NEXT CLEANUP EXECUTION
                // ----------------------------------------------------

                cleanupRunning = false;
            });

    }, CLEANUP_INTERVAL_MS);

    // ----------------------------------------------------------
    // SECTION 3.8: DON'T KEEP NODE ALIVE JUST FOR THIS TIMER
    //
    // Express itself will keep the server process running.
    // ----------------------------------------------------------

    cleanupTimer.unref();

    // ----------------------------------------------------------
    // SECTION 3.9: CONFIRM SCHEDULER STARTUP
    // ----------------------------------------------------------

    console.log(
        "Development reservation cleanup scheduler started (60-second interval).",
    );
}

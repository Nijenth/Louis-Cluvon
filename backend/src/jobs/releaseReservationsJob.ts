/**
 * FILE: src/jobs/releaseReservationsJob.ts
 * PURPOSE: Release every expired reservation, in batches.
 *
 * Production runs this from a scheduler (for example a hosting
 * platform's cron, every minute) via `npm run job:release-reservations`.
 * The development server's in-process scheduler covers local work.
 *
 * Safe to run on several machines at once: each batch skips orders
 * another worker has locked (see releaseExpiredReservations).
 */

import {
  releaseExpiredReservationsDetailed,
  type ReleaseResult,
} from "../checkout/releaseExpiredReservations.js";

// Bounds one run, so it always finishes.
const MAX_BATCHES = 50;

export async function releaseAllExpiredReservations(): Promise<ReleaseResult> {
  const total: ReleaseResult = { cancelled: 0, deferred: 0, failed: 0 };
  // Shared across batches: each order is attempted once per run.
  const seen: string[] = [];

  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const result = await releaseExpiredReservationsDetailed(seen);
    total.cancelled += result.cancelled;
    total.deferred += result.deferred;
    total.failed += result.failed;

    // Stop when a batch made no progress: nothing left, or only
    // orders that failed or are waiting for payment.
    if (result.cancelled === 0) {
      break;
    }
  }

  return total;
}

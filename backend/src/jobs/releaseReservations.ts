/**
 * FILE: src/jobs/releaseReservations.ts
 * PURPOSE: Command-line entry point for the reservation-release job.
 *
 *   npm run job:release-reservations        (built, for production)
 *   npm run job:release-reservations:dev    (TypeScript, for local use)
 *
 * Exits 0 on success and 1 on failure, so the scheduler can alert.
 */

// Entry point: load backend/.env first (existing variables win).
import "dotenv/config";

// Validates the environment (fails fast on bad configuration).
import "../runtimeEnvironment.js";
import { prisma } from "../db/prisma.js";
import { releaseAllExpiredReservations } from "./releaseReservationsJob.js";

try {
  const result = await releaseAllExpiredReservations();
  console.log(
    `Reservation release: cancelled ${result.cancelled}, ` +
      `waiting for payment ${result.deferred}, failed ${result.failed}.`,
  );
  // Failures need a person, so make the scheduler report them.
  process.exitCode = result.failed > 0 ? 1 : 0;
} catch (error) {
  console.error("Reservation release failed:", error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

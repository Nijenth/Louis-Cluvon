# Quarantined backend tests

From the backend directory, run `npm test` for database-free unit tests.
The Vitest config explicitly lists eligible test files and disables loading
environment files. Review new unit tests for database or live HTTP access
before adding them to that list.

The `.ts.disabled` files here preserve the original sources and assertions
for migration. They are reference files. Do not rename or run them against
a development server or database.

| Archived file | Coverage temporarily unavailable |
| --- | --- |
| `api-smoke.test.ts.disabled` | Eleven HTTP checks for health, catalog validation, search, sorting, pagination, filtering, product detail, images, and missing products. The old suite used whichever server was listening on the local development port. |
| `testCheckoutTransaction.ts.disabled` | Checkout validation, order creation, inventory reservation, same-key replay, and reservation cleanup. |
| `testExpiredReservation.ts.disabled` | Releasing expired reservations, cancelling the order, and checking that a second cleanup has no effect. |
| `testEmptyReservationCleanup.ts.disabled` | Checking that cleanup has no effect when there are no pending orders or reservations. |

The legacy scripts could use the application's Prisma client. Database
names and row counts do not prove that a database is disposable. The
original script paths now stop immediately, with no static or dynamic imports.

The npm run test:integration entry point is disabled in Step 2A. It exits
before loading any runner code. Restore these assertions after the isolated
PostgreSQL lifecycle is separately authorized and implemented. See
the [runner design](../../scripts/integration/README.md).

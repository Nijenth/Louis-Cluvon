# Quarantined backend tests (archived)

These `.ts.disabled` files are the original database-dependent tests.
They ran against the development database and are kept only as a
reference. **Do not rename or run them.**

Their assertions now live in the integration suite, which runs against
a disposable PostgreSQL container (see
`docs/adr/0001-disposable-test-databases.md`):

| Archived file | Replacement |
| --- | --- |
| `api-smoke.test.ts.disabled` | `tests/integration/api.test.ts` |
| `testCheckoutTransaction.ts.disabled` | `tests/integration/checkout.test.ts` and `tests/integration/reservations.test.ts` |
| `testExpiredReservation.ts.disabled` | `tests/integration/reservations.test.ts` |
| `testEmptyReservationCleanup.ts.disabled` | `tests/integration/reservations.test.ts` |

Run them with `npm run test:integration` (requires Docker Desktop).
Database-free unit tests run with `npm test`.

These files can be deleted once you're comfortable with the new suite.

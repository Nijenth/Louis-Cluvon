# ADR-0001: Disposable, runner-owned PostgreSQL containers for integration tests

- **Status:** Accepted
- **Date:** 2026-11-07
- **Supersedes:** the six-stage manual provisioning plan, and integration harness Steps 2A, 2B and 2C (`backend/scripts/integration/`)

## Context

Database-dependent tests (checkout, inventory reservation, idempotency, reservation expiry, API smoke checks) were quarantined because the old scripts ran against `louis_cluvon_dev`.

Three replacement designs followed:

- **2A/2B:** a temporary PostgreSQL cluster on the Windows filesystem, with path, reparse-point and ownership evidence.
- **2C:** a dedicated database inside the developer's PostgreSQL 18 instance, with restricted roles, pg_hba rules, cluster identity and approval records.

Each design added proof requirements, and none reached a running test. Stage 1 of the six-stage plan created `louis_cluvon_it_m1c` and three NOLOGIN roles; Stage 2 (pg_hba changes) was never applied.

The underlying risk was not an attacker on localhost. It was test code reaching the development database, mainly because library modules (`src/db/prisma.ts`, `src/runtimeEnvironment.ts`) loaded `backend/.env` on import.

## Decision

1. **Library modules do not load environment files.** Only entry points (`src/server.ts`, seed and maintenance scripts, the Prisma CLI config) load `.env`.
2. **Integration tests use a PostgreSQL container started by the test runner for that run** (Testcontainers, `postgres:18-alpine`). Isolation is proven by construction:
   - the runner refuses to start if `DATABASE_URL` is already set;
   - it starts the container, creates a randomly named database, and writes a random marker into it;
   - it applies the committed migrations to that database;
   - each test worker receives the connection details from the runner, sets them for the application client, and verifies `current_database()` and the marker before any test writes;
   - the container is removed when the run ends.
3. **Tests use synthetic fixtures** and the committed catalog data files, never a copy of developer data.
4. **Sessions run in a non-UTC time zone (`Asia/Kolkata`)** so time-zone mistakes in reservation logic fail the tests.
5. **CI runs the same harness** on GitHub's Ubuntu runners. CI also applies migrations with `prisma migrate deploy` against a PostgreSQL service container.

## Consequences

- Docker Desktop (WSL 2 backend) is required to run `npm run test:integration` locally. Unit tests do not need Docker.
- No changes to `pg_hba.conf`, Windows ACLs or PostgreSQL roles are needed for testing.
- The Step 2A–2C code and its unit tests remain in the repository for reference. They are not used by the new harness and can be deleted in a separate commit.
- `louis_cluvon_it_m1c` and its three NOLOGIN roles are unused. Decommission them later with explicit approval.
- The test harness applies migration SQL directly rather than through the Prisma CLI, which keeps it independent of Prisma engine downloads. CI covers `prisma migrate deploy` separately.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Finish Step 2C | Manual role, pg_hba and attestation work; shares the developer instance; no CI parity. |
| Second native cluster (2A/2B) | Windows filesystem risk is what made these designs complex. |
| Compose file + `.env.test` + URL guard | Simpler than 2C, but relies on configuration being correct rather than on construction. |
| In-memory database (PGlite) | Not faithful enough for `FOR UPDATE`, `SKIP LOCKED` and raw SQL. |

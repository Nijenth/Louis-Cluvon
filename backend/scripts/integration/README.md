# Dedicated PostgreSQL integration harness

Step 2C prepares a dedicated, manually provisioned test database inside the
existing PostgreSQL 18 instance. Steps 2A and 2B remain in the repository as
reference code. The dedicated path does not use the Windows filesystem
adapter or provision a temporary cluster.

The integration command still exits immediately. The dedicatedTarget module
contains pure validators and test-only Prisma schema and migration paths.
It supplies no datasource, has no dotenv import, and reads no environment
variables. There is no executable integration Prisma CLI config or client.

## Administrator workflow for a later authorized run

1. Approve the exact PostgreSQL instance, new disposable database, two test
   logins, and authentication rule changes with a rollback plan. Provision
   a fresh database from template0 under a separate administrator owner.
   Keep connections disabled while setting up access.
2. Revoke PUBLIC CONNECT and TEMPORARY on the test database. Grant only the
   intended database access. Use a dedicated migration login with DDL in the
   test application schema, and a distinct runtime login with schema usage
   and only the required table and sequence privileges. Give neither login
   database ownership, elevated role attributes, role memberships, nor
   write access to the identity marker. Keep development grants intact.
3. Review pg_hba.conf before enabling connections. Allow the exact test
   database and test logins via IPv4 loopback SCRAM. Place reject rules for
   those logins on every other applicable database and connection path
   before any broader allow rules. A per-role CONNECT revoke cannot cancel
   a grant inherited through PUBLIC. An administrator must verify effective
   grants and rule ordering independently. Never use louis_cluvon_dev as a
   negative-test target.
4. Record the exact endpoint and independently observed cluster system
   identifier, database OID, owner, and fresh administrator-owned 128-bit
   marker. Make the marker readable by the two test logins. Supply the
   approval record through a separate trusted channel from the credentials.
   Both roles must be confirmed restricted to the one approved database.
5. After explicit approval for the first migration and test run, verify the
   actual server identity and access restrictions before enabling writes.
   Use the same explicit connection settings and verify each physical
   runtime pool session before Prisma can use it. For the migration CLI,
   which opens its own sessions, independently verify the exact migration
   connection settings and keep the approved server-side role restriction
   in force. Use the installed Prisma 7 migrate deploy with a dedicated
   config and no shadow database. Leave reset, db push, and database drop
   disabled. Any later destructive action requires separate approval and
   fresh independent verification of the exact target.

## Configuration and trust boundary

The input contains target, migration, and runtime. Target has host, port,
and database. The validator requires literal IPv4 loopback, an integer
port, and a louis_cluvon_it_ database name. Migration and runtime contain
only user and password and must match distinct approved logins, named with
lc_it_migrate_ and lc_it_runtime_ prefixes. Connection strings and ambient
PostgreSQL options are not inputs. A future launcher must use only the
explicit approved settings and strip inherited DATABASE_URL,
SHADOW_DATABASE_URL, PostgreSQL overrides, dotenv overrides, and Node
preloads. Pass only the relevant role credentials to each child.

The separate approval record has scope dedicated-postgres-integration,
target, identity, and roles. Identity contains systemIdentifier,
databaseOid, databaseOwner, and marker. Roles contains migration and
runtime evidence with the exact login, restricted flags, empty
memberships, and the single allowed database. The returned preparation
contains no password. verifyDedicatedSession compares supplied observations
with the approved endpoint, identity, and expected login and current role.

The validators check shape and consistency. They cannot authenticate an
approval record, prove password provenance, inspect live grants or HBA
rules, or establish that observations came from the session that will
write. The future runner must obtain those facts from trusted sources and
fail closed when they are unavailable or change. These controls do not
remove shared-instance resource and administrator risks.

## Minimal later service changes

Make createPendingOrder and releaseExpiredReservations take a required
Prisma client parameter. Remove their application Prisma singleton
imports. Pass the existing application client from routes/orders.ts and
checkout/startReservationCleanupScheduler.ts. Pass the verified runtime
client from the integration tests. Keep the SQL, transaction options, and
business rules unchanged. Port synthetic checkout rollback, last-unit
concurrency, idempotency, and reservation expiry cases first. Keep the
HTTP smoke suite and original assertions quarantined until separately
authorized.

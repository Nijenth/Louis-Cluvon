# Louis Cluvon engineering instructions

Apply the global engineering rules alongside this file. Follow narrower
repository instructions for their scope. Treat read-only requests as
inspection tasks and stay within the action and environment the owner has
authorized.

## Architecture and code

- Keep React and Vite responsible for presentation and interaction. Keep
  Express and PostgreSQL authoritative for identity, prices, stock, order
  totals, and state transitions.
- Inventory the existing routes, providers, services, Prisma models,
  migrations, and tests before proposing changes. Classify each need as
  done, extend, partial, or missing. Reuse the working implementation.
- Make the smallest change that works through the normal entry point.
  Preserve existing API behavior, stored records, and approved visual
  design. Review compatibility before changing response shapes or public
  URLs. Document intentional API changes in a versioned contract.
- Use explicit types at API boundaries. Validate untrusted data at runtime
  and map inputs and outputs to allowed fields. Keep Prisma persistence
  models and generated client types internal to the backend.
- Write short explanatory comments where intent is hard to recover from the
  code. Explain lock order, the reason for a security check, units, time
  conversion, retry behavior, or migration compatibility. Update comments
  with the code. Avoid restating a line of code or leaving obsolete plans
  in route headers.

## Configuration, identity, and privacy

- Validate the environment at startup. Require an explicit mode, validate
  the storefront origin and port, and require environment-specific
  configuration for sensitive features. Invalid configuration must fail
  closed. Enable development writes only in an explicitly authorized mode.
- Keep `.env.example` and other environment templates free of real
  credentials. Document required variables and their purpose with safe
  placeholders. Frontend build variables are public. Keep credentials in
  the approved secret store or ignored local files.
- Never commit `.env`, `.env.local`, private keys, credentials, tokens, or
  database dumps. Verify Git tracking and the effective ignore rules for
  the paths in scope before staging files.
- Never automatically delete unfamiliar project or AI-tool configuration
  directories or add them to ignore rules. Inspect their purpose and
  confirm the intended treatment with the owner before changing them.
- Derive identity from a verified server session or verified provider
  credential. Enforce ownership and role checks on the server for every
  protected operation. Apply the same origin and CSRF policy to browser
  mutations, and use secure cookie settings appropriate to the deployment.
- Allowlist private response fields. Prevent shared caching of customer
  data. Redact secrets, session data, credentials, and personal information
  by key at every nesting level before logging. Use request and event IDs
  for diagnosis. Keep live data and machine-specific paths out of Git.

## Database and migrations

- Use disposable PostgreSQL for data-dependent tests. Provision a target
  for the run, use synthetic fixtures, and verify its identity and
  readiness from actual state. Use the same explicit connection for
  verification and writes. Check the shadow target separately if used.
- Treat a database name, an empty table, localhost, and a non-production
  environment flag as insufficient evidence of isolation. Fail closed if
  the target cannot be proven. Never fall back to the application database.
- Keep isolation proportionate (see `docs/adr/0001-disposable-test-databases.md`).
  A PostgreSQL container that the test runner starts for that run, reached
  only through the connection details the runner received, with no
  application `.env` loaded and a runner-written marker verified before
  writes, is sufficient evidence of isolation. Do not add filesystem,
  cluster-identity, role-attestation, pg_hba, or approval-record checks for
  this case. Extend the existing harness instead of designing a new one.
- Never query or modify a persistent application database without explicit
  approval. This includes developer and production databases. Follow the
  global checksum rule and stop writers before taking a database checksum.
  Keep seeds and diagnostic scripts scoped to their verified, authorized
  target.
- Review schema and SQL migration changes together, including SQL-only
  constraints, foreign keys, indexes, and locking impact. Preserve applied
  migration history. Plan backfills before adding required constraints to
  populated tables. Rehearse fresh installation and representative
  upgrades on disposable data.
- Before applying a migration to a persistent environment, present the
  target, SQL, compatibility risks, expected lock or downtime, preflight
  and postflight checks, backup status, and recovery plan for approval.

## Time

- Represent instants in UTC. Serialize API instants as ISO 8601 with an
  explicit UTC designator. Convert to the customer's time zone at the
  presentation boundary. Model calendar-only values separately.
- Prefer time-zone-aware PostgreSQL columns for new instants where the
  schema decision permits. For existing zone-less columns that store UTC,
  use explicit UTC conversion for SQL comparisons and writes. Avoid
  relying on implicit database or host time-zone conversion.
- Use a consistent clock for reservation decisions inside each transaction.
  Test the exact expiry boundary and behavior under a non-UTC database
  session. Verify existing timestamp semantics before proposing a data
  conversion or changing a column type.

## Orders, payments, and inventory

- Store money as integer minor units with a validated currency. Define the
  currency and rounding rules before supporting a market. Calculate
  authoritative prices, discounts, tax, shipping, and totals on the
  backend. Preserve purchase-time item and address snapshots.
- Use a hosted payment flow from an approved provider. Keep card data out
  of application storage and logs. Separate sandbox and live credentials.
  Keep all payment processing in sandbox mode until live integration is
  separately authorized. A browser redirect or client-supplied status
  cannot authorize payment or fulfillment.
- Verify webhook signatures over the provider-required payload before
  processing. Bind events to the intended merchant, order, amount, and
  currency. Deduplicate provider events durably. Define and test duplicate,
  out-of-order, late, and failed events, including refunds and
  reconciliation.
- Bind checkout idempotency keys to customer and immutable request
  intent. Reject mismatched reuse. Define how customers retry or restart
  after expiration or cancellation.
- Keep reservation, consumption, and release consistent with the order
  transition. Use atomic database updates and a documented lock order.
  Protect inventory bounds at the database boundary. Make workers safe
  to retry and run concurrently. Alert on failed releases and reconcile
  discrepancies before attempting a repair.
- Keep public inventory to availability labels. Put staff adjustments,
  refund actions, and fulfillment behind explicit roles and audit trails.

## Verification and review

- Select checks for the affected surface. Run backend type checking and
  relevant tests for backend changes. Run frontend lint and the TypeScript
  build for frontend changes. Add a regression test for a behavior fix
  where the existing suite does not catch the failure.
- Test auth and ownership through the HTTP boundary. Test transactional
  checkout and inventory with disposable PostgreSQL and concurrent
  requests. Test browser-critical paths for catalog, bag, login, address,
  and checkout. Include accessibility and mobile keyboard checks for
  affected UI.
- Validate migration upgrades on populated synthetic fixtures. Use
  provider sandbox events to test payments and webhook failure paths.
  Keep the local and CI setup reproducible from a clean checkout.
- Require passing CI and independent review before merging changes to
  auth, payment, inventory, migration, or release paths. Report the final
  revision checked, commands or scenarios run, and gaps. Rerun scoped
  checks after changes to the verified area. Treat local, hosted, and
  independent review evidence separately.
- Update setup instructions, contracts, and runbooks when behavior or
  commands change. Follow the global design-note and incident-lesson rules.

## Approval boundaries

- Once implementation is authorized, proceed with reversible in-scope
  source edits, reviews, and checks against verified disposable data.
  Keep work in the approved checkout and preserve unrelated edits.
- Obtain explicit approval covering the concrete change and destination
  before committing, pushing, opening a shared PR, merging, or deploying.
  Include any deployment triggered by the proposed Git action.
- Obtain separate explicit approval for persistent database access or
  changes, migration or backfill execution, destructive operations,
  credential rotation, live payment actions, and customer communications.
  Identify the target, impact, recovery path, and verification before
  requesting approval. Follow the Prisma consent checkpoint for covered
  destructive commands.
- Get owner approval for breaking public contracts, new production
  dependencies or vendors, material hosting or spending decisions,
  supported markets, permission changes, and customer-data policies.

# Louis Cluvon

A full-stack luxury fashion storefront: React + Vite frontend, Express + Prisma + PostgreSQL backend.

```
frontend/   React 19, React Router, Vite
backend/    Express 5, Prisma 7 (pg adapter), PostgreSQL 18
docs/       Architecture notes and decision records (ADRs)
```

## Requirements

- Node.js 22 or newer (CI uses Node 24)
- PostgreSQL 18 for local development
- Docker Desktop (WSL 2 backend), only for `npm run test:integration`

## First-time setup

```bash
# Backend
cd backend
npm ci
cp .env.example .env        # then fill in DATABASE_URL for louis_cluvon_dev
npm run db:generate         # generate the Prisma client
npm run db:deploy           # apply committed migrations to your dev database
npm run db:seed             # import the fictional catalog (products start unpublished)
npm run db:seed:images      # attach the Keystone Bag drawings

# Frontend
cd ../frontend
npm ci
```

## Running locally

```bash
cd backend  && npm run dev   # API on http://localhost:3001
cd frontend && npm run dev   # storefront on http://localhost:5173 (proxies /api)
```

## Checks

| Command | Where | What it does | Needs |
|---|---|---|---|
| `npm run typecheck` | backend | TypeScript for app, scripts, seeds and tests | — |
| `npm test` | backend | Unit tests (no database) | — |
| `npm run test:integration` | backend | Checkout, inventory, reservation expiry, Stripe payment and webhook handling, catalog API and ownership tests against a **disposable PostgreSQL container** | Docker Desktop running |
| `npm test` | e2e | Browser smoke tests in Chromium: browse, bag, register, sign in, guest bag merge, address book, checkout and order history | Docker Desktop running |
| `npm run lint` | frontend | ESLint | — |
| `npm run build` | both | Production build | — |

Integration tests never touch `louis_cluvon_dev`. They refuse to start if `DATABASE_URL` is set in your shell, start a fresh `postgres:18-alpine` container, create a random database with a marker, apply the migrations, verify the marker before writing, and delete the container afterwards. See [ADR-0001](docs/adr/0001-disposable-test-databases.md).

### Browser tests (Playwright)

```bash
cd e2e
npm ci
npx playwright install chromium   # first time only
npm test                          # or: npm test -- --headed  to watch
npm run report                    # open the last HTML report
```

`npm test` starts a disposable database with the catalog, then Playwright starts its own API on port 3101 and storefront on port 5174, so your dev servers on 3001/5173 can keep running. It refuses to run if started any other way. Run `npm ci` in `backend` and `frontend` first.

### Payments (Stripe test mode)

Payments are optional. Without Stripe settings, orders are reserved but "Pay Now" explains that online payment isn't available. To try real test payments locally:

1. In the Stripe dashboard (test mode), create a secret key with **Custom permissions → Checkout Sessions: Write**.
2. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and run `stripe login`.
3. In a separate terminal, forward webhooks to the API and copy the `whsec_…` secret it prints:
   ```bash
   stripe listen --forward-to localhost:3001/api/payments/stripe/webhook --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired
   ```
4. Add both values to `backend/.env` (never commit them), then restart `npm run dev`:
   ```
   STRIPE_SECRET_KEY=rk_test_...
   STRIPE_WEBHOOK_SECRET=whsec_...
   ```
5. Check out, and on Stripe's page pay with card `4242 4242 4242 4242`, any future expiry date and any CVC. The order page should switch to **Order Confirmed**.

Only test keys are accepted; the API refuses to start with a live key. How payments are confirmed is described in [ADR-0002](docs/adr/0002-stripe-checkout-payments.md).

### Production jobs

Unpaid orders hold stock until their reservation expires. In development the API releases them every minute. In production, run this from a scheduler (for example the hosting platform's cron) **every minute**:

```bash
npm run build                      # once, at deploy
npm run job:release-reservations   # scheduled
```

It prints how many orders it cancelled, kept for a pending payment, or failed, and exits with code 1 if any failed, so the scheduler can alert. Several copies can run at once safely.

### CI

GitHub Actions runs all of the above on every push to `main` and on pull requests, and also checks that `schema.prisma` matches the committed migrations.

## Database commands (backend)

| Command | Use |
|---|---|
| `npm run db:migrate` | Create a new migration after editing `schema.prisma` (dev database) |
| `npm run db:deploy` | Apply committed migrations |
| `npm run db:status` | Show migration status |
| `npm run db:generate` | Regenerate the Prisma client |
| `npm run db:seed` | Import or update the catalog from `prisma/data/*.json` |

These commands use `DATABASE_URL` from `backend/.env`, so they target your development database.

## Engineering rules

See [`AGENTS.md`](AGENTS.md) for architecture, security, database, and approval rules, and [`docs/adr/`](docs/adr/) for recorded decisions.

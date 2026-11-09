# Louis Cluvon

[![CI](https://github.com/Nijenth/Louis-Cluvon/actions/workflows/ci.yml/badge.svg)](https://github.com/Nijenth/Louis-Cluvon/actions/workflows/ci.yml)

A full-stack luxury fashion storefront: catalogue, bag, customer accounts, address book, stock reservation, Stripe payments, order history and a staff dashboard for fulfilling orders. React and TypeScript on the front, Express, Prisma and PostgreSQL behind it, and tested end to end.

Louis Cluvon is a fictional fashion house built as a portfolio project. Payments run in **Stripe test mode**, so no real money moves, and the campaign photography was created with AI.

![Louis Cluvon homepage](docs/screenshots/home.webp)

| Collection | Product |
|---|---|
| ![Collection with department tabs and search](docs/screenshots/collection.webp) | ![Product page with size, colour and hardware options](docs/screenshots/product.webp) |
| **Checkout** | **Order confirmed by Stripe webhook** |
| ![Checkout with saved address and order review](docs/screenshots/checkout.webp) | ![Paid order with delivery address and totals](docs/screenshots/order-confirmed.webp) |
| **Staff dashboard: every order** | **Staff dashboard: fulfilling an order** |
| ![Staff order list with status filters](docs/screenshots/staff-orders.webp) | ![Order detail with the next fulfilment step and a history of who changed it](docs/screenshots/staff-order.webp) |

<p>
  <img src="docs/screenshots/phone-home.webp" alt="Homepage on a phone" width="260">
  <img src="docs/screenshots/phone-product.webp" alt="Product page on a phone" width="260">
</p>

## Features

- **Catalogue** with department filters, search and per-variant pricing (size, colour, hardware).
- **Shopping bag** for guests and customers; a guest bag is merged into the account on sign-in.
- **Accounts:** registration, sign-in with Argon2id-hashed passwords and HTTP-only session cookies, profile and address book.
- **Checkout** that reserves stock for a limited time, then hands off to **Stripe Checkout**.
- **Payment confirmation by verified Stripe webhooks**, idempotent and safe against duplicate or out-of-order events.
- **Automatic release** of unpaid reservations, checking Stripe first so a paid order is never cancelled.
- **Staff dashboard** at `/admin`, with its own staff accounts and sign-in: staff see every order, filter by status, and move paid orders through processing, shipped and delivered, with a history of who changed what.
- **Order history**, newsletter sign-up and opt-out, information pages and a 404 page.
- Responsive layout for phones and desktops, usable with a keyboard.

## How it works

```mermaid
flowchart LR
  B[Browser<br/>React + Vite] -->|/api JSON| A[Express API]
  A -->|Prisma| D[(PostgreSQL)]
  A -->|Create Checkout Session| S[Stripe]
  S -->|Signed webhook| A
  J[Release job<br/>every minute] --> D
  J -->|Check session| S
```

The browser never decides prices, stock or totals; the API recalculates everything from the database.

## Engineering highlights

- **No overselling under concurrency.** Stock is reserved inside a transaction with row locks taken in one global order (user, order, inventory by variant), so two customers can't buy the last unit and transactions can't deadlock. A database `CHECK` constraint backs this up.
- **Staff kept apart from customers.** Staff have their own accounts, sign-in page and session cookie, so a staff session can't shop and a customer account can never reach the dashboard. Sessions are checked against the database on every request, so disabling an account works immediately. Status changes lock the order row and only move one step forward, so two staff clicking at once can't skip a step, and each change is recorded in an audit table.
- **Idempotent checkout and payments.** Retried checkout requests reuse an idempotency key; each Stripe event is recorded once, and a payment is only confirmed if the session, amount and currency all match the order.
- **Defensive by default.** Origin checks on sign-in, bag, account, checkout and payment requests, rate limits on sign-up, sign-in, checkout, payment and newsletter endpoints, security headers via Helmet, and no internal IDs in API responses.
- **Disposable test databases.** Integration and browser tests start their own PostgreSQL container, verify a marker before writing, and never touch the development database ([ADR-0001](docs/adr/0001-disposable-test-databases.md)).
- **Recorded decisions.** Architecture choices live in [`docs/adr/`](docs/adr/), including the payment design ([ADR-0002](docs/adr/0002-stripe-checkout-payments.md)).

## Tech stack

| Area | Tools |
|---|---|
| Frontend | React 19, React Router, TypeScript, Vite |
| Backend | Node.js, Express 5, TypeScript, Prisma 7 |
| Database | PostgreSQL 18 |
| Payments | Stripe Checkout and webhooks (test mode) |
| Testing | Vitest (unit and integration), Testcontainers, Playwright |
| CI | GitHub Actions: lint, type-check, build, unit, integration, migration drift and browser tests on every pull request; Dependabot |

## Tests

| Suite | Count | What it covers |
|---|---|---|
| Unit | 175 | Configuration and safety checks |
| Integration | 154 | Checkout, concurrency, reservations, Stripe webhooks, ownership, bag, address book, sign-up and sign-in, rate limits, staff sign-in and dashboard, catalogue and newsletter APIs against real PostgreSQL |
| Browser (Playwright) | 17 | Browsing, bag, accounts, address book, checkout, order history, staff sign-in and order fulfilment, navigation, page titles, newsletter, 404 |

## Development


```
frontend/   React 19, React Router, Vite
backend/    Express 5, Prisma 7 (pg adapter), PostgreSQL 18
docs/       Architecture notes and decision records (ADRs)
```

### Requirements

- Node.js 22 or newer (CI uses Node 24)
- PostgreSQL 18 for local development
- Docker Desktop (WSL 2 backend), only for `npm run test:integration`

### First-time setup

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

### Running locally

```bash
cd backend  && npm run dev   # API on http://localhost:3001
cd frontend && npm run dev   # storefront on http://localhost:5173 (proxies /api)
```

### Checks

| Command | Where | What it does | Needs |
|---|---|---|---|
| `npm run typecheck` | backend | TypeScript for app, scripts, seeds and tests | — |
| `npm test` | backend | Unit tests (no database) | — |
| `npm run test:integration` | backend | Checkout, inventory, reservation expiry, Stripe payment and webhook handling, catalog API and ownership tests against a **disposable PostgreSQL container** | Docker Desktop running |
| `npm test` | e2e | Browser smoke tests in Chromium: browse, bag, register, sign in, guest bag merge, address book, checkout and order history | Docker Desktop running |
| `npm run lint` | frontend | ESLint | — |
| `npm run build` | both | Production build | — |

Integration tests never touch `louis_cluvon_dev`. They refuse to start if `DATABASE_URL` is set in your shell, start a fresh `postgres:18-alpine` container, create a random database with a marker, apply the migrations, verify the marker before writing, and delete the container afterwards. See [ADR-0001](docs/adr/0001-disposable-test-databases.md).

#### Browser tests (Playwright)

```bash
cd e2e
npm ci
npx playwright install chromium   # first time only
npm test                          # or: npm test -- --headed  to watch
npm run report                    # open the last HTML report
```

`npm test` starts a disposable database with the catalog, then Playwright starts its own API on port 3101 and storefront on port 5174, so your dev servers on 3001/5173 can keep running. It refuses to run if started any other way. Run `npm ci` in `backend` and `frontend` first.

#### Payments (Stripe test mode)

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

#### Staff dashboard

Staff accounts are separate from customer accounts and are made from the command line only, from `backend`:

```bash
npm run staff:create -- staff@example.com "Store Staff"   # prints a one-time password
npm run staff:reset-password -- staff@example.com          # new password, signs out everywhere
npm run staff:disable -- staff@example.com                 # stop access at once (history is kept)
npm run staff:enable -- staff@example.com
```

Sign in at **http://localhost:5173/admin/login**. The dashboard has its own header, with no shop or bag. Open a paid order and use **Mark as processing**, **Mark as shipped** and **Mark as delivered**. Payment and cancellation stay automatic (Stripe and the release job), so staff can't set those by hand.

#### Production jobs

Unpaid orders hold stock until their reservation expires. In development the API releases them every minute. In production, run this from a scheduler (for example the hosting platform's cron) **every minute**:

```bash
npm run build                      # once, at deploy
npm run job:release-reservations   # scheduled
```

It prints how many orders it cancelled, kept for a pending payment, or failed, and exits with code 1 if any failed, so the scheduler can alert. Several copies can run at once safely.

Behind a hosting platform's proxy or load balancer, set `TRUST_PROXY` (usually `1`) so rate limits see each visitor's real IP instead of the proxy's.

#### CI

GitHub Actions runs all of the above on every push to `main` and on pull requests, and also checks that `schema.prisma` matches the committed migrations.

### Database commands (backend)

| Command | Use |
|---|---|
| `npm run db:migrate` | Create a new migration after editing `schema.prisma` (dev database) |
| `npm run db:deploy` | Apply committed migrations |
| `npm run db:status` | Show migration status |
| `npm run db:generate` | Regenerate the Prisma client |
| `npm run db:seed` | Import or update the catalog from `prisma/data/*.json` |
| `npm run staff:create -- <email> "<name>"` | Create a staff account (see Staff dashboard for reset, disable and enable) |

These commands use `DATABASE_URL` from `backend/.env`, so they target your development database.

### Engineering rules

See [`AGENTS.md`](AGENTS.md) for architecture, security, database, and approval rules, and [`docs/adr/`](docs/adr/) for recorded decisions.

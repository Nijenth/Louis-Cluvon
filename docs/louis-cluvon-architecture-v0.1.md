# LOUIS CLUVON — Full-Stack Architecture v0.1

**Status:** Engineering proposal / working plan · 28 October 2026  
**Founder and creative direction:** User  
**Design collaborator:** Claude  
**Implementation focus:** Backend-first, with early end-to-end integration.

## 1. Product vision and scope

Build the working digital flagship for the original fictional luxury fashion house **LOUIS CLUVON**. Preserve the approved look of the founder's homepage and the Collection 01 design handoff. Distinguish *proposed* catalog products and prices from genuine operational store data.

**First vertical slice (MVP milestone):** A shopper can browse three real database-backed products, view one product's variants and availability, and see the correct authoritative price. No payment processing in the first slice.

**Full project scope (later):** 24 products, variant-specific inventory, accounts, guest/persistent carts, secure checkout, orders, admin management, QR workflows, testing, deployment and monitoring. Mobile app is optional and out of initial scope.

## 2. System boundaries

```text
Browser
  └── React + TypeScript + Vite + CSS (public storefront / admin UI later)
       └── HTTP JSON API
            └── Node.js + Express + TypeScript
                 ├── Prisma ORM → PostgreSQL
                 ├── Media URLs → static media or object storage/CDN (later)
                 └── Payment provider (only when checkout is implemented)
```

- The **backend/database** own product records, variants, prices, inventory and order totals; the frontend does not determine payable prices.
- The **frontend** owns presentation and temporary interaction state. It renders API responses, applies URL parameters for shareable filtered views and handles loading/error states.
- **PostgreSQL** is the authoritative data store. Media files live outside database rows; database stores their paths and metadata.
- Product data from Claude's handoff is **mock/seed input**, not an operational database.

## 3. Existing authoritative design input

- `LOUIS CLUVON — Collection 01 Debut Proposal` defines proposed brand-specific products, materials, colors, names and six product image roles.
- `LOUIS CLUVON — Product Data Contract v0.2` defines `ProductSummary`, `ProductDetail`, `Variant`, `ProductImage`, filter parameters and summary calculation rules.
- `louis-cluvon-phase2-handoff.zip` provides 24 mock product details, 282 proposed variant SKUs, typed contract, asset manifest and shot list.
- Existing catalog decisions recorded in v0.2 are retained: SKU option order **colour → size → finish**; price in integer currency minor units; stock and price belong to variants; public availability labels rather than raw stock counts; backend filtering/sorting/pagination/facets; shareable filter URLs.

Do not silently alter these API shapes during implementation; record contract changes in a versioned document.

## 4. Main data entities

**Catalog (first implementation):**

- `Collection` (slug, name, published state)
- `Category` (slug, name, department)
- `Product` (slug, base SKU, title, description, category/collection, display attributes)
- `ProductOption` / `OptionValue` (colour, size, finish and allowed values)
- `ProductVariant` (unique SKU, options chosen, currency, price in minor units)
- `Inventory` (one record per variant, available/reserved units; not exposed publicly)
- `ProductImage` (role, kind, relative URL, alt text, focal point, ordering; attach to product and optionally colorway)

**Commerce (later milestones):**

- `User`, `Session`, `Address`, `Role` / permissions
- `Cart`, `CartItem` (variant ID and quantity)
- `Order`, `OrderItem`, `Payment`, `Refund`, `InventoryMovement`
- `OrderItem` stores **snapshot** of product title, variant options, currency and unit price at purchase time. It must not recalculate historical prices from current catalog values.
- Order verification QR uses an opaque, non-guessable token / limited-access URL; do not place private order data directly in the QR payload.

Final Prisma relations and constraints will be designed and reviewed before first migration.

## 5. Public API — implement in small increments

**Committed to existing v0.2 catalog contract:**

- `GET /api/products` → `{ data, pageInfo, facets }` with backend filtering, sorting and pagination.
- `GET /api/products/:slug` → `ProductDetail` with option/variant matrix, image gallery.

**First development-only operational check:**

- `GET /api/health` → `{ status: "ok" }` — proves server responds; does not require the database initially.

**Proposed later endpoints (not yet approved/final):**

- `/api/auth/*`, `/api/cart/*`, `/api/checkout/*`, `/api/orders/*`
- `/api/admin/products/*`, `/api/admin/inventory/*`, `/api/admin/orders/*`
- `/api/webhooks/payments` — verified event handler; never trust client-side payment success alone.

The catalog responses are derived on the server from variants and stock. Currency formats are rendered by the client; amounts remain integers in minor units in the API.

## 6. Security and transaction rules

- Validate all API inputs; never trust price, permission, inventory or order totals supplied by a browser.
- Use secure authentication with server-managed sessions in HttpOnly cookies (final provider/session design TBD), password hashing, authorization per route, CSRF protection where appropriate, and rate limiting.
- For orders: validate each variant, re-check authoritative prices and stock, reserve/decrement inventory in transactional operations, prevent overselling and handle retries/idempotency.
- Use a licensed payment processor / hosted payment integration later; verify signed payment webhooks before marking orders paid. Do not store card details.
- Do not commit secrets or `.env` to Git. Maintain `.env.example` without credentials.
- QR payment and order-verification flows are separate from product QR URLs and must be implemented with security review.

## 7. Deployment and quality (later)

- Development: local frontend, local Express API and local PostgreSQL (or a verified managed dev database).
- Production: environment-specific configurations; managed PostgreSQL, reliable backend host, frontend hosting, image storage/CDN, HTTPS and monitoring.
- Testing: TypeScript checks, unit/service tests, API/integration tests, browser E2E tests, accessibility tests, migration/seed tests and basic security checks.
- Automated checks in CI before deploy, with migration/rollback and backup plans. Specific vendors and price commitments remain undecided.

## 8. Milestone sequence

1. **Backend boots:** verify installed Node packages, configure TypeScript, implement `GET /api/health`, run it locally.
2. **Database boots:** PostgreSQL + Prisma, first catalog schema and migration.
3. **Database-backed products:** seed *three* products (Keystone Bag, Portico Blazer, Meridian Suit) from reviewed mock data.
4. **Catalog API:** implement `GET /api/products` and `GET /api/products/:slug` per v0.2; add API tests.
5. **First React integration:** initialize Vite React + TypeScript, render real product data from the API; preserve Claude's design direction.
6. **Expand:** import remaining products/variants and complete visual assets; then cart, accounts, checkout, admin, security and deployment as separate milestones.

**Definition of done for Milestone 4:** Updating a product or variant in PostgreSQL changes the API response without editing React code; invalid inputs fail cleanly; API tests cover prices, variant availability and basic filtering.

## 9. Current local status — based on shared screenshots, not remote access

- `louis-cluvon/` Git repository created on `main` with `frontend/`, `backend/`, `docs/`.
- Node/Express dependencies were installed in the backend according to the last shared terminal screenshot, with an `esbuild` post-install-script warning that needs checking if TypeScript execution fails.
- No running Express server, Prisma schema, database migration or Vite React app has yet been confirmed.

## 10. Decisions intentionally left open

- Hosting providers, payment provider and supported sales countries/currencies.
- Guest versus login-required checkout, tax/shipping details, real merchant capabilities and returns.
- Final account/session design and admin roles.
- Photography production schedule and whether to provide multiple images per colorway.

These should be resolved before the specific feature is built; they do **not** block the first health endpoint and catalog database milestone.

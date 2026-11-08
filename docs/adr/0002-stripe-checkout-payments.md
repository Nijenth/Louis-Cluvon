# ADR-0002: Stripe Checkout (test mode) for order payments

- **Status:** Accepted
- **Date:** 2026-11-07

## Context

Checkout creates `PENDING_PAYMENT` orders that reserve stock for 15 minutes. Orders need a way to be paid. `AGENTS.md` requires a hosted payment flow, sandbox-only credentials until live payments are separately authorized, verified webhooks, durable event deduplication, and defined handling for duplicate, late and failed events.

The owner has an existing Stripe account with test mode. New Stripe accounts in India are invite-only, and extra sandboxes need a live account, so the store shares that test environment with another project.

## Decision

1. **Hosted Stripe Checkout.** The backend creates a Checkout Session from the stored order items (never browser input) and the browser is redirected to Stripe. No card data reaches this application.
2. **Test keys only.** `STRIPE_SECRET_KEY` must be `sk_test_…` or a restricted `rk_test_…`; live keys stop the server at startup. Payments are optional: with no Stripe variables, payment endpoints answer 503.
3. **One open session per order, cards only.** Starting payment reads the order, talks to Stripe with no lock held, then locks the order row briefly to save the session only if the order is still payable and no other click saved one first (the loser returns the winner's page); an open session is reused, an expired one is replaced. Sessions accept cards only (`allowed_payment_method_types`), because delayed methods could complete after the reservation is released. The Stripe idempotency key is derived from the order, its previous session and the planned expiry (rounded to the minute), so a network retry or a double click reuses the session but a new attempt never reuses a key with different parameters. Stripe calls are bounded (8-second timeout, one retry) and never run inside a database transaction (changed 2026-11-08 after a code review).
4. **Reservation outlives the session, and the worker asks Stripe.** Stripe sessions last at least 30 minutes, so starting payment extends the reservation to the session expiry plus 5 minutes. Before releasing an expired order that has a session, the reservation worker retrieves the session (with no locks held): if it is `complete` or still `open`, the order is kept and re-reserved for 30 minutes so a late webhook can confirm it; only an `expired` session is released. If Stripe can't be reached, the order is kept and the failure reported. A customer is never charged for released stock.
5. **Only the webhook confirms payment.** The `?payment=success` redirect only triggers a short re-check in the UI. `POST /api/payments/stripe/webhook` verifies the Stripe signature over the raw body (mounted before `express.json()`), then confirms the order only if the session belongs to this store (`metadata.app = "louis-cluvon"`), is the order's current session, is `paid`, and matches the order's total and currency.
6. **Confirmation is atomic.** In one transaction: claim the event id in `PaymentEvent`, lock the order, lock and check every Inventory row, then move reserved stock to sold (`onHand` and `reserved` both decrease), set `CONFIRMED` and `paidAt`, clear the reservation. If stock doesn't cover the order, nothing changes and the event is recorded as `inventory_inconsistent` rather than retried forever. Lock order everywhere: User (checkout) → Order → Inventory by `variantId` (`src/inventory/lockOrder.ts`).
7. **Every event outcome is recorded.** `PaymentEvent(provider, providerEventId)` is unique, so redeliveries are skipped. The session id is checked before the order status, so a payment for any other session is `session_mismatch`. Outcomes needing a person (`amount_mismatch`, `session_mismatch`, `paid_after_cancellation`, `inventory_inconsistent`, `order_not_found`, `not_payable`) are logged with event and order ids only. Live-mode events are ignored.

## Event handling

| Event | Result |
|---|---|
| `checkout.session.completed`, `payment_status = paid` | Confirm (if all checks pass) |
| `checkout.session.completed`, unpaid | `awaiting_async_payment`, no change |
| `checkout.session.async_payment_succeeded` | Confirm, or `already_confirmed` |
| `checkout.session.async_payment_failed` | Recorded; reservation expires normally |
| `checkout.session.expired` | Recorded; reservation cleaner releases stock |
| Same event delivered again | `duplicate`, no change |
| Session from another project, live-mode events, other event types | `ignored`, nothing stored |
| Stock doesn't cover the order | `inventory_inconsistent`, no change, needs review |
| Paid after the order was cancelled | `paid_after_cancellation`, logged for manual refund |

## Consequences

- Refunds are manual (Stripe dashboard) until staff roles and audit trails exist.
- Production releases reservations with `npm run job:release-reservations` from a scheduler, every minute. It exits 1 when any order failed, so the scheduler can alert.
- Webhooks for local development come from `stripe listen`. Production needs a dashboard webhook endpoint and its own signing secret.
- Inventory bounds are also enforced by the `Inventory_bounds_check` constraint (migration `20261108073000_add_inventory_bounds`).
- Independent review (2026-11-08) found the release/webhook race, lock-order and idempotency issues described above; they are fixed and covered by tests. Remaining low-priority items: compute reservation deadlines with the database clock, and key-based redaction in error logging.

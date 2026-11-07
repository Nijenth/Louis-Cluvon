# ADR-0002: Stripe Checkout (test mode) for order payments

- **Status:** Accepted
- **Date:** 2026-11-07

## Context

Checkout creates `PENDING_PAYMENT` orders that reserve stock for 15 minutes. Orders need a way to be paid. `AGENTS.md` requires a hosted payment flow, sandbox-only credentials until live payments are separately authorized, verified webhooks, durable event deduplication, and defined handling for duplicate, late and failed events.

The owner has an existing Stripe account with test mode. New Stripe accounts in India are invite-only, and extra sandboxes need a live account, so the store shares that test environment with another project.

## Decision

1. **Hosted Stripe Checkout.** The backend creates a Checkout Session from the stored order items (never browser input) and the browser is redirected to Stripe. No card data reaches this application.
2. **Test keys only.** `STRIPE_SECRET_KEY` must be `sk_test_…` or a restricted `rk_test_…`; live keys stop the server at startup. Payments are optional: with no Stripe variables, payment endpoints answer 503.
3. **One open session per order.** Starting payment locks the order row; an open session is reused, an expired one is replaced. The Stripe idempotency key is derived from the order and its previous session.
4. **Reservation outlives the session.** Stripe sessions last at least 30 minutes, so starting payment extends the reservation to the session expiry plus 5 minutes. A customer cannot pay for stock that has already been released.
5. **Only the webhook confirms payment.** The `?payment=success` redirect only triggers a short re-check in the UI. `POST /api/payments/stripe/webhook` verifies the Stripe signature over the raw body (mounted before `express.json()`), then confirms the order only if the session belongs to this store (`metadata.app = "louis-cluvon"`), is the order's current session, is `paid`, and matches the order's total and currency.
6. **Confirmation is atomic.** In one transaction: claim the event id in `PaymentEvent`, lock the order, move reserved stock to sold (`onHand` and `reserved` both decrease, guarded so neither goes negative), set `CONFIRMED` and `paidAt`, clear the reservation. Lock order: Order, then Inventory by `variantId`.
7. **Every event outcome is recorded.** `PaymentEvent(provider, providerEventId)` is unique, so redeliveries are skipped. Outcomes needing a person (`amount_mismatch`, `session_mismatch`, `paid_after_cancellation`, `order_not_found`, `not_payable`) are logged with event and order ids only.

## Event handling

| Event | Result |
|---|---|
| `checkout.session.completed`, `payment_status = paid` | Confirm (if all checks pass) |
| `checkout.session.completed`, unpaid | `awaiting_async_payment`, no change |
| `checkout.session.async_payment_succeeded` | Confirm, or `already_confirmed` |
| `checkout.session.async_payment_failed` | Recorded; reservation expires normally |
| `checkout.session.expired` | Recorded; reservation cleaner releases stock |
| Same event delivered again | `duplicate`, no change |
| Session from another project / other event types | `ignored`, nothing stored |
| Paid after the order was cancelled | `paid_after_cancellation`, logged for manual refund |

## Consequences

- Refunds are manual (Stripe dashboard) until staff roles and audit trails exist.
- The reservation cleaner still runs only in development; production needs a scheduled job before launch.
- Webhooks for local development come from `stripe listen`. Production needs a dashboard webhook endpoint and its own signing secret.
- Inventory bounds are guarded in the update statements; a database `CHECK` constraint on `Inventory` is a recommended follow-up.

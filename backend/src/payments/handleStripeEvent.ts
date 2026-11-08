/**
 * FILE: src/payments/handleStripeEvent.ts
 * PURPOSE: Apply a verified Stripe webhook event to an order.
 *
 * Call only with an event whose signature has been verified.
 *
 * RULES:
 * - Each Stripe event is processed once: its id is stored in
 *   PaymentEvent, and a redelivery is recognised and skipped.
 * - An order is confirmed only when the event is for this store,
 *   for the order's current Checkout session, fully paid, and for
 *   exactly the order's total and currency.
 * - Confirmation turns reserved stock into sold stock in the same
 *   transaction (onHand and reserved both go down).
 * - Anything unexpected (wrong amount, a different session, payment
 *   for a cancelled order) is recorded with its outcome and logged
 *   for manual reconciliation. Nothing is refunded automatically.
 *
 * LOCKING: Order row (FOR UPDATE), then Inventory rows in variantId
 * order (src/inventory/lockOrder.ts), like checkout and release.
 *
 * Throwing rolls everything back, including the PaymentEvent row,
 * so Stripe's retry processes the event again.
 */

import { randomUUID } from "node:crypto";
import type Stripe from "stripe";

import { prisma } from "../db/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";
import { compareVariantIds } from "../inventory/lockOrder.js";
import { STRIPE_APP_TAG } from "./paymentGateway.js";

export type PaymentEventOutcome =
  | "ignored"
  | "duplicate"
  | "confirmed"
  | "already_confirmed"
  | "awaiting_async_payment"
  | "async_payment_failed"
  | "session_expired"
  | "order_not_found"
  | "session_mismatch"
  | "amount_mismatch"
  | "paid_after_cancellation"
  | "inventory_inconsistent"
  | "not_payable";

const SESSION_EVENT_TYPES = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
]);

// Outcomes a person needs to look at.
const NEEDS_REVIEW = new Set<PaymentEventOutcome>([
  "order_not_found",
  "session_mismatch",
  "amount_mismatch",
  "paid_after_cancellation",
  "inventory_inconsistent",
  "not_payable",
]);

export async function handleStripeEvent(event: Stripe.Event): Promise<PaymentEventOutcome> {
  // Only test-mode keys are allowed (stripeConfig.ts), so a live
  // event can only be a misconfiguration: never act on it.
  if (event.livemode || !SESSION_EVENT_TYPES.has(event.type)) {
    return "ignored";
  }

  const session = event.data.object as Stripe.Checkout.Session;
  const orderId = session.metadata?.orderId;

  // Sessions from other projects on the same Stripe account.
  if (session.metadata?.app !== STRIPE_APP_TAG || !orderId) {
    return "ignored";
  }

  const outcome = await prisma.$transaction(async (tx) => {
    // Claim the event id. No row back means we have already seen it.
    // The row id is random on purpose: with an id derived from the
    // event, two copies arriving at once could collide on the primary
    // key, which ON CONFLICT below doesn't cover, and fail with 500
    // instead of answering "duplicate".
    const claimed = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "PaymentEvent" ("id", "provider", "providerEventId", "eventType", "outcome", "createdAt")
      VALUES (${`pe_${randomUUID()}`}, 'stripe', ${event.id}, ${event.type}, 'processing', (NOW() AT TIME ZONE 'UTC'))
      ON CONFLICT ("provider", "providerEventId") DO NOTHING
      RETURNING "id"
    `;
    if (claimed.length === 0) {
      return "duplicate" as const;
    }

    const result = await applyToOrder(tx, event.type, session, orderId);

    await tx.paymentEvent.update({
      where: { provider_providerEventId: { provider: "stripe", providerEventId: event.id } },
      data: {
        outcome: result,
        orderId: result === "order_not_found" ? null : orderId,
      },
    });

    return result;
  },
  // Generous limits: waits for another transaction holding the order
  // lock (a checkout or release) instead of failing and relying on
  // Stripe's retry.
  { maxWait: 10_000, timeout: 20_000 });

  if (NEEDS_REVIEW.has(outcome)) {
    // Event and order ids only; no customer or card data.
    console.error(
      `Stripe event ${event.id} (${event.type}) for order ${orderId} needs review: ${outcome}`,
    );
  }

  return outcome;
}

async function applyToOrder(
  tx: Prisma.TransactionClient,
  eventType: string,
  session: Stripe.Checkout.Session,
  orderId: string,
): Promise<PaymentEventOutcome> {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE
  `;
  if (locked.length === 0) {
    return "order_not_found";
  }

  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      currency: true,
      totalAmount: true,
      stripeCheckoutSessionId: true,
      items: { select: { variantId: true, quantity: true } },
    },
  });

  if (eventType === "checkout.session.expired") {
    // The reservation cleaner releases the stock when it expires.
    return "session_expired";
  }
  if (eventType === "checkout.session.async_payment_failed") {
    return "async_payment_failed";
  }

  // checkout.session.completed or async_payment_succeeded.
  if (session.payment_status !== "paid") {
    // Delayed payment methods report completion before the money arrives.
    return "awaiting_async_payment";
  }

  // A payment for any session other than the order's current one
  // (for example a second charge) always needs a person.
  if (session.id !== order.stripeCheckoutSessionId) {
    return "session_mismatch";
  }
  if (order.status === "CONFIRMED") {
    return "already_confirmed";
  }
  if (order.status === "CANCELLED") {
    return "paid_after_cancellation";
  }
  if (order.status !== "PENDING_PAYMENT") {
    return "not_payable";
  }
  if (
    session.amount_total !== order.totalAmount ||
    session.currency !== order.currency.toLowerCase()
  ) {
    return "amount_mismatch";
  }

  // Turn the reservation into a sale.
  const quantities = new Map<string, number>();
  for (const item of order.items) {
    if (item.variantId !== null) {
      quantities.set(item.variantId, (quantities.get(item.variantId) ?? 0) + item.quantity);
    }
  }

  const variantIds = [...quantities.keys()].sort(compareVariantIds);

  // Lock and check every row first, so a problem is recorded
  // durably (and the order left untouched) instead of rolling back
  // and leaving Stripe to retry an event that can never succeed.
  for (const variantId of variantIds) {
    const quantity = quantities.get(variantId)!;
    const rows = await tx.$queryRaw<Array<{ onHand: number; reserved: number }>>`
      SELECT "onHand", "reserved" FROM "Inventory"
      WHERE "variantId" = ${variantId}
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row || row.onHand < quantity || row.reserved < quantity) {
      return "inventory_inconsistent";
    }
  }

  for (const variantId of variantIds) {
    const quantity = quantities.get(variantId)!;
    await tx.$executeRaw`
      UPDATE "Inventory"
      SET "onHand" = "onHand" - ${quantity}::integer,
          "reserved" = "reserved" - ${quantity}::integer,
          "updatedAt" = (NOW() AT TIME ZONE 'UTC')
      WHERE "variantId" = ${variantId}
    `;
  }

  await tx.order.update({
    where: { id: order.id },
    data: {
      status: "CONFIRMED",
      paidAt: new Date(),
      reservationExpiresAt: null,
    },
  });

  return "confirmed";
}

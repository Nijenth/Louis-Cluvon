/**
 * FILE: src/payments/startCheckoutPayment.ts
 * PURPOSE: Send a customer to Stripe's hosted page to pay for one of
 *          their pending orders.
 *
 * RULES:
 * - Only the order's owner, only while it is PENDING_PAYMENT and its
 *   reservation has not expired.
 * - Amounts come from the order's stored items, never the browser.
 * - At most one open Stripe session per order: an open session is
 *   reused, so two tabs cannot lead to two payments.
 * - Stripe sessions last at least 30 minutes, so the reservation is
 *   extended to outlive the session. A customer can then never pay
 *   for stock that was already released.
 *
 * LOCKING: no database lock is held while Stripe is called, so a slow
 * Stripe can't pile up locks or database connections. It runs in
 * three steps:
 *   1. Read and check the order (no lock).
 *   2. Talk to Stripe: reuse the open session or create a new one.
 *   3. Lock the order row briefly and save the session only if
 *      nothing changed meanwhile (still payable, and no other click
 *      saved a session first).
 * If another click won step 3, this one returns the winner's page,
 * and the session it created is never shown to anyone; it expires
 * unused, and a webhook for it would not match the order anyway.
 * Lock order: Order only.
 */

import { prisma } from "../db/prisma.js";
import { CheckoutRejectedError } from "../checkout/createPendingOrder.js";
import type { PaymentGateway } from "./paymentGateway.js";

// Stripe requires expires_at to be at least 30 minutes ahead.
const SESSION_LIFETIME_MS = 31 * 60 * 1000;
// Keep stock reserved a little longer than the session can be paid.
const RESERVATION_BUFFER_MS = 5 * 60 * 1000;
// Clicks within the same minute send identical requests, so Stripe's
// idempotency key returns one session for all of them.
const EXPIRY_ROUNDING_MS = 60 * 1000;

const ORDER_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  currency: true,
  totalAmount: true,
  reservationExpiresAt: true,
  stripeCheckoutSessionId: true,
  user: { select: { email: true } },
  items: {
    orderBy: { productName: "asc" },
    select: {
      productName: true,
      sku: true,
      quantity: true,
      unitPriceAmount: true,
      lineTotalAmount: true,
    },
  },
} as const;

// Throws the customer-facing reason when an order can't be paid.
function assertPayable(status: string, expired: boolean | null): void {
  if (status === "CONFIRMED") {
    throw new CheckoutRejectedError(409, "This order has already been paid");
  }
  if (status !== "PENDING_PAYMENT") {
    throw new CheckoutRejectedError(409, "This order can no longer be paid");
  }
  if (expired !== false) {
    throw new CheckoutRejectedError(
      409,
      "This order's reservation has expired. Please check out again",
    );
  }
}

async function openSessionUrl(gateway: PaymentGateway, sessionId: string): Promise<string | null> {
  const existing = await gateway.retrieveCheckoutSession(sessionId);
  if (existing.status === "open" && existing.url) {
    return existing.url;
  }
  if (existing.status === "complete") {
    throw new CheckoutRejectedError(
      409,
      "Your payment is being confirmed. Please refresh in a moment",
    );
  }
  return null;
}

export async function startCheckoutPayment(input: {
  userId: string;
  orderNumber: string;
  storefrontOrigin: string;
  gateway: PaymentGateway;
}): Promise<{ url: string }> {
  const { userId, orderNumber, storefrontOrigin, gateway } = input;

  // ---- Step 1: read and check, no lock ----
  const found = await prisma.$queryRaw<Array<{ id: string; expired: boolean | null }>>`
    SELECT "id",
           ("reservationExpiresAt" <= (NOW() AT TIME ZONE 'UTC')) AS "expired"
    FROM "Order"
    WHERE "orderNumber" = ${orderNumber}
      AND "userId" = ${userId}
  `;
  const row = found[0];
  if (!row) {
    throw new CheckoutRejectedError(404, "Order not found");
  }

  const order = await prisma.order.findUniqueOrThrow({
    where: { id: row.id },
    select: ORDER_SELECT,
  });
  assertPayable(order.status, row.expired);

  // ---- Step 2: Stripe, no lock ----
  if (order.stripeCheckoutSessionId) {
    const url = await openSessionUrl(gateway, order.stripeCheckoutSessionId);
    if (url) {
      return { url };
    }
  }

  const itemsTotal = order.items.reduce((sum, item) => sum + item.lineTotalAmount, 0);
  if (order.items.length === 0 || itemsTotal !== order.totalAmount) {
    // Shipping and tax are not charged yet, so the items must add
    // up to the total. Refuse rather than charge a wrong amount.
    throw new Error(`Order ${order.orderNumber} items do not match its total`);
  }

  const sessionExpiresAt = new Date(
    Math.ceil((Date.now() + SESSION_LIFETIME_MS) / EXPIRY_ROUNDING_MS) * EXPIRY_ROUNDING_MS,
  );
  const orderUrl = `${storefrontOrigin}/account/orders/${encodeURIComponent(order.orderNumber)}`;

  const session = await gateway.createCheckoutSession({
    orderId: order.id,
    orderNumber: order.orderNumber,
    customerEmail: order.user.email,
    currency: order.currency,
    lineItems: order.items.map((item) => ({
      name: item.productName,
      sku: item.sku,
      unitAmount: item.unitPriceAmount,
      quantity: item.quantity,
    })),
    successUrl: `${orderUrl}?payment=success`,
    cancelUrl: `${orderUrl}?payment=cancelled`,
    expiresAt: sessionExpiresAt,
    idempotencyKey: [
      order.id,
      order.stripeCheckoutSessionId ?? "first",
      Math.floor(sessionExpiresAt.getTime() / 1000),
    ].join(":"),
  });

  if (!session.url) {
    throw new Error("Stripe did not return a Checkout URL");
  }
  const sessionUrl = session.url;

  // ---- Step 3: short lock, save only if nothing changed ----
  const saved = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{ status: string; expired: boolean | null; stripeCheckoutSessionId: string | null }>
    >`
      SELECT "status",
             ("reservationExpiresAt" <= (NOW() AT TIME ZONE 'UTC')) AS "expired",
             "stripeCheckoutSessionId"
      FROM "Order"
      WHERE "id" = ${order.id}
      FOR UPDATE
    `;
    const current = locked[0];
    if (!current) {
      throw new CheckoutRejectedError(404, "Order not found");
    }
    assertPayable(current.status, current.expired);

    // Another click saved its session first: use that one.
    if (
      current.stripeCheckoutSessionId !== order.stripeCheckoutSessionId &&
      current.stripeCheckoutSessionId !== session.id
    ) {
      return { won: false as const, sessionId: current.stripeCheckoutSessionId };
    }

    const { reservationExpiresAt } = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { reservationExpiresAt: true },
    });
    const reservationNeeded = new Date(sessionExpiresAt.getTime() + RESERVATION_BUFFER_MS);
    await tx.order.update({
      where: { id: order.id },
      data: {
        stripeCheckoutSessionId: session.id,
        reservationExpiresAt:
          reservationExpiresAt && reservationExpiresAt > reservationNeeded
            ? reservationExpiresAt
            : reservationNeeded,
      },
    });
    return { won: true as const };
  });

  if (saved.won) {
    return { url: sessionUrl };
  }

  const winnerUrl = saved.sessionId ? await openSessionUrl(gateway, saved.sessionId) : null;
  if (!winnerUrl) {
    throw new CheckoutRejectedError(409, "Please try paying again in a moment");
  }
  return { url: winnerUrl };
}

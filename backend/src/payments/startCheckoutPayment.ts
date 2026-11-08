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
 * LOCKING: the order row is locked (FOR UPDATE) for the whole call,
 * including the Stripe request, so concurrent "Pay" clicks for the
 * same order run one at a time and can never open two sessions.
 * The Stripe client's timeouts keep that lock short (see
 * paymentGateway.ts), and the webhook waits up to 10 seconds for it.
 * Lock order: Order only.
 */

import { prisma } from "../db/prisma.js";
import { CheckoutRejectedError } from "../checkout/createPendingOrder.js";
import type { PaymentGateway } from "./paymentGateway.js";

// Stripe requires expires_at to be at least 30 minutes ahead.
const SESSION_LIFETIME_MS = 31 * 60 * 1000;
// Keep stock reserved a little longer than the session can be paid.
const RESERVATION_BUFFER_MS = 5 * 60 * 1000;

export async function startCheckoutPayment(input: {
  userId: string;
  orderNumber: string;
  storefrontOrigin: string;
  gateway: PaymentGateway;
}): Promise<{ url: string }> {
  const { userId, orderNumber, storefrontOrigin, gateway } = input;

  return prisma.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; expired: boolean | null }>
      >`
        SELECT "id",
               ("reservationExpiresAt" <= (NOW() AT TIME ZONE 'UTC')) AS "expired"
        FROM "Order"
        WHERE "orderNumber" = ${orderNumber}
          AND "userId" = ${userId}
        FOR UPDATE
      `;

      const row = locked[0];
      if (!row) {
        throw new CheckoutRejectedError(404, "Order not found");
      }

      const order = await tx.order.findUniqueOrThrow({
        where: { id: row.id },
        select: {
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
        },
      });

      if (order.status === "CONFIRMED") {
        throw new CheckoutRejectedError(409, "This order has already been paid");
      }
      if (order.status !== "PENDING_PAYMENT") {
        throw new CheckoutRejectedError(409, "This order can no longer be paid");
      }
      if (row.expired !== false) {
        throw new CheckoutRejectedError(
          409,
          "This order's reservation has expired. Please check out again",
        );
      }

      // Reuse a session that is still open.
      if (order.stripeCheckoutSessionId) {
        const existing = await gateway.retrieveCheckoutSession(order.stripeCheckoutSessionId);
        if (existing.status === "open" && existing.url) {
          return { url: existing.url };
        }
        if (existing.status === "complete") {
          throw new CheckoutRejectedError(
            409,
            "Your payment is being confirmed. Please refresh in a moment",
          );
        }
      }

      const itemsTotal = order.items.reduce((sum, item) => sum + item.lineTotalAmount, 0);
      if (order.items.length === 0 || itemsTotal !== order.totalAmount) {
        // Shipping and tax are not charged yet, so the items must add
        // up to the total. Refuse rather than charge a wrong amount.
        throw new Error(`Order ${order.orderNumber} items do not match its total`);
      }

      const sessionExpiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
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

      const reservationNeeded = new Date(sessionExpiresAt.getTime() + RESERVATION_BUFFER_MS);
      await tx.order.update({
        where: { id: order.id },
        data: {
          stripeCheckoutSessionId: session.id,
          reservationExpiresAt:
            order.reservationExpiresAt && order.reservationExpiresAt > reservationNeeded
              ? order.reservationExpiresAt
              : reservationNeeded,
        },
      });

      return { url: session.url };
    },
    // Allows for the bounded Stripe request inside the transaction.
    { maxWait: 10_000, timeout: 20_000 },
  );
}

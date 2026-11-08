/**
 * FILE: src/payments/paymentGateway.ts
 * PURPOSE: The small part of Stripe this store uses, behind an
 *          interface so tests can use a fake without network calls.
 */

import Stripe from "stripe";

import type { StripeConfig } from "./stripeConfig.js";

// Marks Checkout sessions created by this store. Webhook events for
// sessions without it (for example from another project sharing the
// same Stripe test account) are ignored.
export const STRIPE_APP_TAG = "louis-cluvon";

export type CheckoutLineItem = {
  name: string;
  sku: string;
  unitAmount: number;
  quantity: number;
};

export type CheckoutSessionRequest = {
  orderId: string;
  orderNumber: string;
  customerEmail: string;
  currency: string;
  lineItems: CheckoutLineItem[];
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
  // Identifies this exact request (order, previous session and
  // expiry), so a network retry returns the session Stripe already
  // created. A new attempt has a new expiry and so a new key: Stripe
  // rejects reusing a key with different parameters.
  idempotencyKey: string;
};

export type CheckoutSessionInfo = {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
};

export interface PaymentGateway {
  createCheckoutSession(request: CheckoutSessionRequest): Promise<CheckoutSessionInfo>;
  retrieveCheckoutSession(sessionId: string): Promise<CheckoutSessionInfo>;
  // Throws if the signature does not match the raw body.
  parseWebhookEvent(rawBody: Buffer, signature: string): Stripe.Event;
}

function toSessionInfo(session: Stripe.Checkout.Session): CheckoutSessionInfo {
  // Anything other than open or complete cannot be paid any more.
  const status: CheckoutSessionInfo["status"] =
    session.status === "open" ? "open" : session.status === "complete" ? "complete" : "expired";
  return {
    id: session.id,
    url: session.url ?? null,
    status,
  };
}

export function createStripeGateway(config: StripeConfig): PaymentGateway {
  // Bound every Stripe call (worst case about 2 × 8 seconds) so a
  // slow Stripe can't hold a customer's request open for long. No
  // database lock is held during these calls.
  const stripe = new Stripe(config.secretKey, {
    timeout: 8_000,
    maxNetworkRetries: 1,
  });

  return {
    async createCheckoutSession(request) {
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          // Cards confirm immediately. Delayed methods (bank debits)
          // could complete days after the reservation is released.
          allowed_payment_method_types: ["card"],
          client_reference_id: request.orderId,
          customer_email: request.customerEmail,
          line_items: request.lineItems.map((item) => ({
            quantity: item.quantity,
            price_data: {
              currency: request.currency.toLowerCase(),
              unit_amount: item.unitAmount,
              product_data: {
                name: item.name,
                description: `Ref. ${item.sku}`,
              },
            },
          })),
          success_url: request.successUrl,
          cancel_url: request.cancelUrl,
          // Stripe expects seconds since the epoch.
          expires_at: Math.floor(request.expiresAt.getTime() / 1000),
          metadata: {
            app: STRIPE_APP_TAG,
            orderId: request.orderId,
            orderNumber: request.orderNumber,
          },
          payment_intent_data: {
            metadata: {
              app: STRIPE_APP_TAG,
              orderId: request.orderId,
              orderNumber: request.orderNumber,
            },
          },
        },
        { idempotencyKey: request.idempotencyKey },
      );
      return toSessionInfo(session);
    },

    async retrieveCheckoutSession(sessionId) {
      return toSessionInfo(await stripe.checkout.sessions.retrieve(sessionId));
    },

    parseWebhookEvent(rawBody, signature) {
      return stripe.webhooks.constructEvent(rawBody, signature, config.webhookSecret);
    },
  };
}

// ============================================================
// SHARED INSTANCE
// ============================================================

let gateway: PaymentGateway | null | undefined;

export function configurePaymentGateway(config: StripeConfig | null): void {
  gateway = config ? createStripeGateway(config) : null;
}

// null means payments are not configured.
export function getPaymentGateway(): PaymentGateway | null {
  if (gateway === undefined) {
    throw new Error("Payment gateway used before configurePaymentGateway().");
  }
  return gateway;
}

// For background work that may run where payments were never
// configured (for example tests of the reservation worker).
export function getPaymentGatewayIfConfigured(): PaymentGateway | null {
  return gateway ?? null;
}

export function setPaymentGatewayForTests(testGateway: PaymentGateway | null): void {
  gateway = testGateway;
}

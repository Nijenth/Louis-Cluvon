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
  // Same key for a retry of the same attempt, so Stripe returns the
  // session it already created instead of making a second one.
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
  const stripe = new Stripe(config.secretKey);

  return {
    async createCheckoutSession(request) {
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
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

export function setPaymentGatewayForTests(testGateway: PaymentGateway | null): void {
  gateway = testGateway;
}

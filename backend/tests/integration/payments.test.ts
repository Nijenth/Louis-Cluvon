/**
 * Stripe payment tests.
 *
 * Checkout sessions use an in-memory fake (no network). Webhooks use
 * the real Stripe library to sign and verify payloads, so signature
 * checking is tested for real.
 */

import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { createApp } from "../../src/app.js";
import { createPendingOrder } from "../../src/checkout/createPendingOrder.js";
import { releaseExpiredReservations } from "../../src/checkout/releaseExpiredReservations.js";
import {
  setPaymentGatewayForTests,
  STRIPE_APP_TAG,
  type CheckoutSessionInfo,
  type CheckoutSessionRequest,
  type PaymentGateway,
} from "../../src/payments/paymentGateway.js";
import {
  createCustomer,
  getInventory,
  prisma,
  resetDatabase,
  setStock,
  TEST_ORIGIN,
  type TestCustomer,
} from "./helpers.js";

const SKU = "LC01-M-SUI-007-CST-44";
const WEBHOOK_SECRET = "whsec_integrationtestsecret";
const stripe = new Stripe("sk_test_integrationtests");
const app = createApp();

// ------------------------------------------------------------
// Fake gateway
// ------------------------------------------------------------

class FakeGateway implements PaymentGateway {
  created: CheckoutSessionRequest[] = [];
  sessions = new Map<string, CheckoutSessionInfo>();
  // Runs while "Stripe" is handling the request, to test what the
  // store does in the meantime.
  duringCreate?: () => Promise<void>;

  async createCheckoutSession(req: CheckoutSessionRequest): Promise<CheckoutSessionInfo> {
    this.created.push(req);
    await this.duringCreate?.();
    const id = `cs_test_${this.created.length}_${randomUUID().slice(0, 8)}`;
    const session: CheckoutSessionInfo = {
      id,
      url: `https://checkout.stripe.test/c/pay/${id}`,
      status: "open",
    };
    this.sessions.set(id, session);
    return session;
  }

  async retrieveCheckoutSession(id: string): Promise<CheckoutSessionInfo> {
    const session = this.sessions.get(id);
    if (!session) throw new Error(`No such session ${id}`);
    return session;
  }

  parseWebhookEvent(rawBody: Buffer, signature: string): Stripe.Event {
    return stripe.webhooks.constructEvent(rawBody, signature, WEBHOOK_SECRET);
  }
}

let gateway: FakeGateway;

beforeEach(async () => {
  await resetDatabase();
  gateway = new FakeGateway();
  setPaymentGatewayForTests(gateway);
});

afterEach(() => {
  setPaymentGatewayForTests(null);
});

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

async function pendingOrder(quantity = 2) {
  await setStock(SKU, 5);
  const customer = await createCustomer([{ sku: SKU, quantity }]);
  const { order } = await createPendingOrder(customer.id, {
    addressId: customer.addressId,
    idempotencyKey: randomUUID(),
  });
  return { customer, order };
}

function startPayment(customer: TestCustomer, orderNumber: string) {
  return request(app)
    .post(`/api/orders/${orderNumber}/payment`)
    .set("Cookie", customer.cookie)
    .set("Origin", TEST_ORIGIN);
}

async function paidOrder() {
  const { customer, order } = await pendingOrder();
  const started = await startPayment(customer, order.orderNumber);
  expect(started.status).toBe(200);
  const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  return { customer, order: stored };
}

function sessionEvent(
  type: string,
  session: Partial<Stripe.Checkout.Session> & { id: string },
  eventId = `evt_${randomUUID().replaceAll("-", "")}`,
) {
  return {
    id: eventId,
    object: "event",
    type,
    data: { object: { object: "checkout.session", ...session } },
  };
}

function completedEvent(
  order: { id: string; totalAmount: number; currency: string; stripeCheckoutSessionId: string | null },
  overrides: Partial<Stripe.Checkout.Session> = {},
  eventId?: string,
) {
  return sessionEvent(
    "checkout.session.completed",
    {
      id: order.stripeCheckoutSessionId!,
      payment_status: "paid",
      status: "complete",
      amount_total: order.totalAmount,
      currency: order.currency.toLowerCase(),
      metadata: { app: STRIPE_APP_TAG, orderId: order.id },
      ...overrides,
    },
    eventId,
  );
}

function sendWebhook(event: object, secret = WEBHOOK_SECRET) {
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return request(app)
    .post("/api/payments/stripe/webhook")
    .set("Content-Type", "application/json")
    .set("Stripe-Signature", signature)
    .send(payload);
}

// ------------------------------------------------------------
// Starting payment
// ------------------------------------------------------------

describe("POST /api/orders/:orderNumber/payment", () => {
  test("creates a Checkout session from the stored order", async () => {
    const { customer, order } = await pendingOrder(2);

    const response = await startPayment(customer, order.orderNumber);

    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body.url).toMatch(/^https:\/\/checkout\.stripe\.test\//);

    expect(gateway.created).toHaveLength(1);
    const sent = gateway.created[0]!;
    const items = await prisma.orderItem.findMany({ where: { orderId: order.id } });
    expect(sent).toMatchObject({
      orderId: order.id,
      orderNumber: order.orderNumber,
      currency: order.currency,
      successUrl: `${TEST_ORIGIN}/account/orders/${order.orderNumber}?payment=success`,
      cancelUrl: `${TEST_ORIGIN}/account/orders/${order.orderNumber}?payment=cancelled`,
    });
    expect(sent.lineItems).toEqual([
      { name: items[0]!.productName, sku: SKU, unitAmount: items[0]!.unitPriceAmount, quantity: 2 },
    ]);
    expect(sent.lineItems.reduce((s, i) => s + i.unitAmount * i.quantity, 0)).toBe(order.totalAmount);

    // Stripe sessions need at least 30 minutes; stock stays reserved longer.
    expect(sent.expiresAt.getTime() - Date.now()).toBeGreaterThanOrEqual(30 * 60 * 1000);
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.stripeCheckoutSessionId).toBe([...gateway.sessions.keys()][0]);
    expect(stored.reservationExpiresAt!.getTime()).toBeGreaterThan(sent.expiresAt.getTime());
  });

  test("reuses the open session instead of creating a second one", async () => {
    const { customer, order } = await pendingOrder();

    const first = await startPayment(customer, order.orderNumber);
    const second = await startPayment(customer, order.orderNumber);

    expect(second.body.url).toBe(first.body.url);
    expect(gateway.created).toHaveLength(1);
  });

  test("holds no database lock while Stripe is called", async () => {
    const { customer, order } = await pendingOrder();
    let lockedByPayment: boolean | undefined;
    gateway.duringCreate = async () => {
      // NOWAIT fails at once if another transaction holds the row.
      lockedByPayment = await prisma
        .$transaction((tx) => tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${order.id} FOR UPDATE NOWAIT`)
        .then(() => false, () => true);
    };

    const response = await startPayment(customer, order.orderNumber);

    expect(response.status).toBe(200);
    expect(lockedByPayment).toBe(false);
  });

  test("concurrent Pay clicks end on one saved session and the same page", async () => {
    const { customer, order } = await pendingOrder();

    const responses = await Promise.all([
      startPayment(customer, order.orderNumber),
      startPayment(customer, order.orderNumber),
      startPayment(customer, order.orderNumber),
    ]);

    expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    const savedUrl = gateway.sessions.get(stored.stripeCheckoutSessionId!)!.url;
    expect(responses.map((r) => r.body.url)).toEqual([savedUrl, savedUrl, savedUrl]);
  });

  test("an order cancelled while Stripe is busy is not paid", async () => {
    const { customer, order } = await pendingOrder();
    gateway.duringCreate = async () => {
      await prisma.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    };

    const response = await startPayment(customer, order.orderNumber);

    expect(response.status).toBe(409);
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.stripeCheckoutSessionId).toBeNull();
  });

  test("creates a new session after the previous one expired", async () => {
    const { customer, order } = await pendingOrder();
    await startPayment(customer, order.orderNumber);
    const [firstId] = gateway.sessions.keys();
    gateway.sessions.get(firstId!)!.status = "expired";

    const again = await startPayment(customer, order.orderNumber);

    expect(again.status).toBe(200);
    expect(gateway.created).toHaveLength(2);
    expect(gateway.created[1]!.idempotencyKey).not.toBe(gateway.created[0]!.idempotencyKey);
  });

  test("only the owner can pay for an order", async () => {
    const { order } = await pendingOrder();
    const stranger = await createCustomer();

    expect((await startPayment(stranger, order.orderNumber)).status).toBe(404);
    expect(gateway.created).toHaveLength(0);
  });

  test("requires a session and the storefront origin", async () => {
    const { customer, order } = await pendingOrder();

    const anonymous = await request(app)
      .post(`/api/orders/${order.orderNumber}/payment`)
      .set("Origin", TEST_ORIGIN);
    const crossSite = await request(app)
      .post(`/api/orders/${order.orderNumber}/payment`)
      .set("Cookie", customer.cookie)
      .set("Origin", "https://evil.example");

    expect(anonymous.status).toBe(401);
    expect(crossSite.status).toBe(403);
    expect(gateway.created).toHaveLength(0);
  });

  test("refuses an order whose reservation has expired", async () => {
    const { customer, order } = await pendingOrder();
    await prisma.order.update({
      where: { id: order.id },
      data: { reservationExpiresAt: new Date(Date.now() - 1_000) },
    });

    expect((await startPayment(customer, order.orderNumber)).status).toBe(409);
    expect(gateway.created).toHaveLength(0);
  });

  test("refuses an order that is already paid", async () => {
    const { customer, order } = await paidOrder();
    await sendWebhook(completedEvent(order));

    expect((await startPayment(customer, order.orderNumber)).status).toBe(409);
  });

  test("answers 503 when payments are not configured", async () => {
    const { customer, order } = await pendingOrder();
    setPaymentGatewayForTests(null);

    expect((await startPayment(customer, order.orderNumber)).status).toBe(503);
  });
});

// ------------------------------------------------------------
// Webhooks
// ------------------------------------------------------------

describe("POST /api/payments/stripe/webhook", () => {
  test("confirms a paid order and turns the reservation into a sale", async () => {
    const { order } = await paidOrder();
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 2 });

    const response = await sendWebhook(completedEvent(order));

    expect(response.status).toBe(200);
    expect(response.body.outcome).toBe("confirmed");
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.status).toBe("CONFIRMED");
    expect(stored.paidAt).not.toBeNull();
    expect(stored.reservationExpiresAt).toBeNull();
    expect(await getInventory(SKU)).toEqual({ onHand: 3, reserved: 0 });
  });

  test("a redelivered event is only applied once", async () => {
    const { order } = await paidOrder();
    const event = completedEvent(order);

    await sendWebhook(event);
    const again = await sendWebhook(event);

    expect(again.status).toBe(200);
    expect(again.body.outcome).toBe("duplicate");
    expect(await getInventory(SKU)).toEqual({ onHand: 3, reserved: 0 });
    expect(await prisma.paymentEvent.count()).toBe(1);
  });

  test("a second, different success event does not consume stock again", async () => {
    const { order } = await paidOrder();
    await sendWebhook(completedEvent(order));

    const second = await sendWebhook(
      sessionEvent("checkout.session.async_payment_succeeded", {
        id: order.stripeCheckoutSessionId!,
        payment_status: "paid",
        amount_total: order.totalAmount,
        currency: order.currency.toLowerCase(),
        metadata: { app: STRIPE_APP_TAG, orderId: order.id },
      }),
    );

    expect(second.body.outcome).toBe("already_confirmed");
    expect(await getInventory(SKU)).toEqual({ onHand: 3, reserved: 0 });
  });

  test("rejects a bad signature without recording anything", async () => {
    const { order } = await paidOrder();

    const response = await sendWebhook(completedEvent(order), "whsec_wrongsecret");

    expect(response.status).toBe(400);
    expect(await prisma.paymentEvent.count()).toBe(0);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "PENDING_PAYMENT",
    );
  });

  test("rejects a missing signature", async () => {
    const response = await request(app)
      .post("/api/payments/stripe/webhook")
      .set("Content-Type", "application/json")
      .send("{}");
    expect(response.status).toBe(400);
  });

  test("does not confirm when the amount does not match", async () => {
    const { order } = await paidOrder();

    const response = await sendWebhook(completedEvent(order, { amount_total: order.totalAmount - 1 }));

    expect(response.body.outcome).toBe("amount_mismatch");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "PENDING_PAYMENT",
    );
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 2 });
    const recorded = await prisma.paymentEvent.findFirstOrThrow();
    expect(recorded).toMatchObject({ outcome: "amount_mismatch", orderId: order.id });
  });

  test("does not confirm when the currency does not match", async () => {
    const { order } = await paidOrder();
    const response = await sendWebhook(completedEvent(order, { currency: "eur" }));
    expect(response.body.outcome).toBe("amount_mismatch");
  });

  test("does not confirm a session that is not the order's current one", async () => {
    const { order } = await paidOrder();
    const response = await sendWebhook(completedEvent(order, { id: "cs_test_someothersession" }));
    expect(response.body.outcome).toBe("session_mismatch");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "PENDING_PAYMENT",
    );
  });

  test("waits for delayed payment methods", async () => {
    const { order } = await paidOrder();
    const response = await sendWebhook(completedEvent(order, { payment_status: "unpaid" }));
    expect(response.body.outcome).toBe("awaiting_async_payment");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "PENDING_PAYMENT",
    );
  });

  test("records payment for an order that was already cancelled", async () => {
    const { order } = await paidOrder();
    // Stripe reports the session expired, so the worker may release it.
    gateway.sessions.get(order.stripeCheckoutSessionId!)!.status = "expired";
    await prisma.order.update({
      where: { id: order.id },
      data: { reservationExpiresAt: new Date(Date.now() - 1_000) },
    });
    expect(await releaseExpiredReservations()).toBe(1);

    const response = await sendWebhook(completedEvent(order));

    expect(response.body.outcome).toBe("paid_after_cancellation");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "CANCELLED",
    );
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 0 });
  });

  test("ignores events from other projects on the same Stripe account", async () => {
    const response = await sendWebhook(
      sessionEvent("checkout.session.completed", {
        id: "cs_test_otherproject",
        payment_status: "paid",
        metadata: { app: "someone-else", orderId: "x" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.body.outcome).toBe("ignored");
    expect(await prisma.paymentEvent.count()).toBe(0);
  });

  test("ignores live-mode events (only test mode is allowed)", async () => {
    const { order } = await paidOrder();
    const response = await sendWebhook({ ...completedEvent(order), livemode: true });
    expect(response.body.outcome).toBe("ignored");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "PENDING_PAYMENT",
    );
  });

  test("records inconsistent stock for review without touching the order", async () => {
    const { order } = await paidOrder();
    const variant = await prisma.productVariant.findUniqueOrThrow({ where: { sku: SKU } });
    await prisma.inventory.update({ where: { variantId: variant.id }, data: { reserved: 0 } });

    const response = await sendWebhook(completedEvent(order));

    expect(response.status).toBe(200);
    expect(response.body.outcome).toBe("inventory_inconsistent");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "PENDING_PAYMENT",
    );
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 0 });
    expect((await prisma.paymentEvent.findFirstOrThrow()).outcome).toBe("inventory_inconsistent");
  });

  test("ignores event types the store does not use", async () => {
    const response = await sendWebhook({
      id: "evt_unrelated",
      object: "event",
      type: "customer.created",
      data: { object: { id: "cus_1", object: "customer" } },
    });
    expect(response.body.outcome).toBe("ignored");
  });

  test("records an expired session and leaves the order to the reservation cleaner", async () => {
    const { order } = await paidOrder();
    const response = await sendWebhook(
      sessionEvent("checkout.session.expired", {
        id: order.stripeCheckoutSessionId!,
        metadata: { app: STRIPE_APP_TAG, orderId: order.id },
      }),
    );
    expect(response.body.outcome).toBe("session_expired");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "PENDING_PAYMENT",
    );
  });

  test("the owner sees the order as confirmed", async () => {
    const { customer, order } = await paidOrder();
    await sendWebhook(completedEvent(order));

    const response = await request(app).get(`/api/orders/${order.orderNumber}`).set("Cookie", customer.cookie);

    expect(response.body.order.status).toBe("CONFIRMED");
    expect(response.body.order.paidAt).toEqual(expect.any(String));
    expect(response.body.order).not.toHaveProperty("stripeCheckoutSessionId");
  });

  test("concurrent deliveries of the same event confirm once", async () => {
    const { order } = await paidOrder();
    const event = completedEvent(order);

    const results = await Promise.all([sendWebhook(event), sendWebhook(event), sendWebhook(event)]);

    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(results.map((r) => r.body.outcome).sort()).toEqual(["confirmed", "duplicate", "duplicate"]);
    expect(await getInventory(SKU)).toEqual({ onHand: 3, reserved: 0 });
  });
});

// ------------------------------------------------------------
// Reservation release and payments together
// ------------------------------------------------------------

describe("reservation release with Stripe sessions", () => {
  async function expire(orderId: string) {
    await prisma.order.update({
      where: { id: orderId },
      data: { reservationExpiresAt: new Date(Date.now() - 1_000) },
    });
  }

  test("a paid order whose webhook is late is kept, then confirmed", async () => {
    const { order } = await paidOrder();
    gateway.sessions.get(order.stripeCheckoutSessionId!)!.status = "complete";
    await expire(order.id);

    expect(await releaseExpiredReservations()).toBe(0);

    const kept = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(kept.status).toBe("PENDING_PAYMENT");
    expect(kept.reservationExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 25 * 60 * 1000);
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 2 });

    const response = await sendWebhook(completedEvent(order));
    expect(response.body.outcome).toBe("confirmed");
    expect(await getInventory(SKU)).toEqual({ onHand: 3, reserved: 0 });
  });

  test("an order whose Stripe page is still open is kept", async () => {
    const { order } = await paidOrder();
    await expire(order.id);

    expect(await releaseExpiredReservations()).toBe(0);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "PENDING_PAYMENT",
    );
  });

  test("an order whose Stripe session expired is released", async () => {
    const { order } = await paidOrder();
    gateway.sessions.get(order.stripeCheckoutSessionId!)!.status = "expired";
    await expire(order.id);

    expect(await releaseExpiredReservations()).toBe(1);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "CANCELLED",
    );
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 0 });
  });

  test("if Stripe can't be reached, the order is kept and the failure reported", async () => {
    const { order } = await paidOrder();
    gateway.retrieveCheckoutSession = async () => {
      throw new Error("Stripe unavailable");
    };
    await expire(order.id);

    const { releaseExpiredReservationsDetailed } = await import(
      "../../src/checkout/releaseExpiredReservations.js"
    );
    expect(await releaseExpiredReservationsDetailed()).toEqual({
      cancelled: 0,
      deferred: 0,
      failed: 1,
    });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "PENDING_PAYMENT",
    );
  });
});

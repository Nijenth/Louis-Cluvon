/**
 * Authorization tests through the HTTP boundary: customers can only
 * see and change their own addresses and orders, and mutations need
 * a session and the storefront Origin.
 */

import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, test } from "vitest";

import { createApp } from "../../src/app.js";
import { createPendingOrder } from "../../src/checkout/createPendingOrder.js";
import {
  createCustomer,
  prisma,
  resetDatabase,
  setStock,
  TEST_ORIGIN,
} from "./helpers.js";

const SKU = "LC01-M-SUI-007-CST-44";
const app = createApp();

beforeEach(resetDatabase);

describe("addresses", () => {
  test("a customer only sees their own addresses", async () => {
    const alice = await createCustomer();
    const bob = await createCustomer();

    const response = await request(app).get("/api/account/addresses").set("Cookie", bob.cookie);

    expect(response.status).toBe(200);
    const ids = (response.body.addresses as Array<{ id: string }>).map((a) => a.id);
    expect(ids).toEqual([bob.addressId]);
    expect(ids).not.toContain(alice.addressId);
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  test("a customer cannot edit another customer's address", async () => {
    const alice = await createCustomer();
    const bob = await createCustomer();

    const response = await request(app)
      .patch(`/api/account/addresses/${alice.addressId}`)
      .set("Cookie", bob.cookie)
      .set("Origin", TEST_ORIGIN)
      .send({ city: "Changed By Bob" });

    expect(response.status).toBe(404);
    const address = await prisma.customerAddress.findUniqueOrThrow({
      where: { id: alice.addressId },
    });
    expect(address.city).toBe("Test City");
  });

  test("a customer cannot delete another customer's address", async () => {
    const alice = await createCustomer();
    const bob = await createCustomer();

    const response = await request(app)
      .delete(`/api/account/addresses/${alice.addressId}`)
      .set("Cookie", bob.cookie)
      .set("Origin", TEST_ORIGIN);

    expect(response.status).toBe(404);
    expect(await prisma.customerAddress.count({ where: { id: alice.addressId } })).toBe(1);
  });

  test("requires a session", async () => {
    expect((await request(app).get("/api/account/addresses")).status).toBe(401);
  });

  test("rejects mutations from another origin", async () => {
    const alice = await createCustomer();

    const response = await request(app)
      .post("/api/account/addresses")
      .set("Cookie", alice.cookie)
      .set("Origin", "https://evil.example")
      .send({
        recipientName: "Attacker",
        line1: "1 Evil Street",
        city: "Elsewhere",
        postalCode: "000000",
        countryCode: "IN",
      });

    expect(response.status).toBe(403);
    expect(await prisma.customerAddress.count({ where: { userId: alice.id } })).toBe(1);
  });

  test("rejects an expired session", async () => {
    const alice = await createCustomer();
    await prisma.authSession.updateMany({
      where: { userId: alice.id },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const response = await request(app).get("/api/account/addresses").set("Cookie", alice.cookie);
    expect(response.status).toBe(401);
  });
});

describe("orders", () => {
  test("a customer only sees their own orders", async () => {
    await setStock(SKU, 5);
    const alice = await createCustomer([{ sku: SKU, quantity: 1 }]);
    const bob = await createCustomer();
    const aliceOrder = await createPendingOrder(alice.id, {
      addressId: alice.addressId,
      idempotencyKey: randomUUID(),
    });

    const bobView = await request(app).get("/api/orders").set("Cookie", bob.cookie);
    const aliceView = await request(app).get("/api/orders").set("Cookie", alice.cookie);

    expect(bobView.status).toBe(200);
    expect(bobView.body.orders).toEqual([]);
    expect(
      (aliceView.body.orders as Array<{ orderNumber: string }>).map((o) => o.orderNumber),
    ).toEqual([aliceOrder.order.orderNumber]);
    expect(aliceView.body.orders[0]).not.toHaveProperty("id");
  });

  test("checkout rejects requests without the storefront origin", async () => {
    const alice = await createCustomer([{ sku: SKU, quantity: 1 }]);

    const response = await request(app)
      .post("/api/orders/checkout")
      .set("Cookie", alice.cookie)
      .send({ addressId: alice.addressId, idempotencyKey: randomUUID() });

    expect(response.status).toBe(403);
    expect(await prisma.order.count()).toBe(0);
  });

  test("a customer can read their own order, and nobody else can", async () => {
    await setStock(SKU, 5);
    const alice = await createCustomer([{ sku: SKU, quantity: 2 }]);
    const bob = await createCustomer();
    const { order } = await createPendingOrder(alice.id, {
      addressId: alice.addressId,
      idempotencyKey: randomUUID(),
    });

    const own = await request(app).get(`/api/orders/${order.orderNumber}`).set("Cookie", alice.cookie);
    expect(own.status).toBe(200);
    expect(own.headers["cache-control"]).toBe("no-store");
    expect(own.body.order).toMatchObject({
      orderNumber: order.orderNumber,
      status: "PENDING_PAYMENT",
      shippingRecipientName: "Test Customer",
    });
    expect(own.body.order.items).toHaveLength(1);
    expect(own.body.order.items[0]).toMatchObject({ sku: SKU, quantity: 2 });
    expect(own.body.order).not.toHaveProperty("userId");
    expect(own.body.order).not.toHaveProperty("idempotencyKey");

    const other = await request(app).get(`/api/orders/${order.orderNumber}`).set("Cookie", bob.cookie);
    expect(other.status).toBe(404);

    const anonymous = await request(app).get(`/api/orders/${order.orderNumber}`);
    expect(anonymous.status).toBe(401);
  });

  test("returns 404 for a malformed order number", async () => {
    const alice = await createCustomer();
    const response = await request(app).get("/api/orders/not-an-order").set("Cookie", alice.cookie);
    expect(response.status).toBe(404);
  });

  test("order history is not cached", async () => {
    const alice = await createCustomer();
    const response = await request(app).get("/api/orders").set("Cookie", alice.cookie);
    expect(response.headers["cache-control"]).toBe("no-store");
  });
});

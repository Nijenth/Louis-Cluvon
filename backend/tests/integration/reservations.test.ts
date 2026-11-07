/**
 * Reservation expiry tests (ported from the quarantined
 * testExpiredReservation and testEmptyReservationCleanup scripts).
 *
 * Database sessions run in Asia/Kolkata (see testDatabase.ts), so an
 * implicit local-time comparison would cancel orders early and fail.
 */

import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";

import { createPendingOrder } from "../../src/checkout/createPendingOrder.js";
import { releaseExpiredReservations } from "../../src/checkout/releaseExpiredReservations.js";
import {
  createCustomer,
  getInventory,
  prisma,
  resetDatabase,
  setStock,
} from "./helpers.js";

const SKU = "LC01-M-SUI-007-CST-44";

async function placeOrder(quantity = 1) {
  const customer = await createCustomer([{ sku: SKU, quantity }]);
  const result = await createPendingOrder(customer.id, {
    addressId: customer.addressId,
    idempotencyKey: randomUUID(),
  });
  return result.order.id;
}

async function expireAt(orderId: string, millisecondsFromNow: number) {
  await prisma.order.update({
    where: { id: orderId },
    data: { reservationExpiresAt: new Date(Date.now() + millisecondsFromNow) },
  });
}

beforeEach(resetDatabase);

describe("releaseExpiredReservations", () => {
  test("does nothing when there are no pending orders", async () => {
    const before = await prisma.inventory.aggregate({ _sum: { reserved: true } });

    expect(await releaseExpiredReservations()).toBe(0);

    const after = await prisma.inventory.aggregate({ _sum: { reserved: true } });
    expect(after._sum.reserved).toBe(before._sum.reserved);
  });

  test("keeps a fresh 15-minute reservation", async () => {
    await setStock(SKU, 5);
    const orderId = await placeOrder();

    expect(await releaseExpiredReservations()).toBe(0);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.status).toBe("PENDING_PAYMENT");
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 1 });
  });

  test("keeps a reservation that expires in one minute", async () => {
    await setStock(SKU, 5);
    const orderId = await placeOrder();
    await expireAt(orderId, 60_000);

    expect(await releaseExpiredReservations()).toBe(0);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status)
      .toBe("PENDING_PAYMENT");
  });

  test("cancels an expired order and restores stock, once", async () => {
    await setStock(SKU, 5);
    const orderId = await placeOrder(2);
    await expireAt(orderId, -1_000);

    expect(await releaseExpiredReservations()).toBe(1);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.status).toBe("CANCELLED");
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 0 });

    // A second run must not release the same stock again.
    expect(await releaseExpiredReservations()).toBe(0);
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 0 });
  });

  test("only cancels the expired order when others are still active", async () => {
    await setStock(SKU, 5);
    const expired = await placeOrder();
    const active = await placeOrder();
    await expireAt(expired, -1_000);

    expect(await releaseExpiredReservations()).toBe(1);

    expect((await prisma.order.findUniqueOrThrow({ where: { id: expired } })).status)
      .toBe("CANCELLED");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: active } })).status)
      .toBe("PENDING_PAYMENT");
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 1 });
  });
});

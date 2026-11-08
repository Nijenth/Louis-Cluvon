/**
 * Production hardening: the reservation-release job and the
 * database guard on inventory bounds.
 */

import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";

import { createPendingOrder } from "../../src/checkout/createPendingOrder.js";
import { releaseAllExpiredReservations } from "../../src/jobs/releaseReservationsJob.js";
import { createCustomer, getInventory, prisma, resetDatabase, setStock } from "./helpers.js";

const SKU = "LC01-M-SUI-007-CST-44";

beforeEach(resetDatabase);

describe("reservation-release job", () => {
  test("releases every expired order, beyond a single batch", async () => {
    // One worker batch handles 20 orders; use more than that.
    const orderCount = 25;
    await setStock(SKU, orderCount + 5);

    for (let i = 0; i < orderCount; i++) {
      const customer = await createCustomer([{ sku: SKU, quantity: 1 }]);
      await createPendingOrder(customer.id, {
        addressId: customer.addressId,
        idempotencyKey: randomUUID(),
      });
    }
    await prisma.order.updateMany({
      data: { reservationExpiresAt: new Date(Date.now() - 1_000) },
    });
    expect(await getInventory(SKU)).toEqual({ onHand: orderCount + 5, reserved: orderCount });

    expect(await releaseAllExpiredReservations()).toEqual({
      cancelled: orderCount,
      deferred: 0,
      failed: 0,
    });

    expect(await prisma.order.count({ where: { status: "CANCELLED" } })).toBe(orderCount);
    expect(await getInventory(SKU)).toEqual({ onHand: orderCount + 5, reserved: 0 });
    expect((await releaseAllExpiredReservations()).cancelled).toBe(0);
  });

  test("one broken order does not stop the others being released", async () => {
    await setStock(SKU, 10);
    const orderIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      const customer = await createCustomer([{ sku: SKU, quantity: 1 }]);
      const { order } = await createPendingOrder(customer.id, {
        addressId: customer.addressId,
        idempotencyKey: randomUUID(),
      });
      orderIds.push(order.id);
    }
    await prisma.order.updateMany({
      data: { reservationExpiresAt: new Date(Date.now() - 1_000) },
    });
    // Corrupt the first order: no items to release.
    await prisma.orderItem.deleteMany({ where: { orderId: orderIds[0] } });

    const result = await releaseAllExpiredReservations();

    expect(result).toEqual({ cancelled: 2, deferred: 0, failed: 1 });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderIds[0] } })).status).toBe(
      "PENDING_PAYMENT",
    );
    expect(await prisma.order.count({ where: { status: "CANCELLED" } })).toBe(2);
  });

  test("two jobs running at once never release the same stock twice", async () => {
    await setStock(SKU, 10);
    for (let i = 0; i < 6; i++) {
      const customer = await createCustomer([{ sku: SKU, quantity: 1 }]);
      await createPendingOrder(customer.id, {
        addressId: customer.addressId,
        idempotencyKey: randomUUID(),
      });
    }
    await prisma.order.updateMany({
      data: { reservationExpiresAt: new Date(Date.now() - 1_000) },
    });

    const [a, b] = await Promise.all([
      releaseAllExpiredReservations(),
      releaseAllExpiredReservations(),
    ]);

    expect(a.cancelled + b.cancelled).toBe(6);
    expect(a.failed + b.failed).toBe(0);
    expect(await getInventory(SKU)).toEqual({ onHand: 10, reserved: 0 });
  });
});

describe("inventory bounds constraint", () => {
  async function inventoryId() {
    const variant = await prisma.productVariant.findUniqueOrThrow({
      where: { sku: SKU },
      select: { id: true },
    });
    return variant.id;
  }

  test.each([
    ["negative stock", { onHand: -1, reserved: 0 }],
    ["negative reservation", { onHand: 5, reserved: -1 }],
    ["more reserved than in stock", { onHand: 2, reserved: 3 }],
  ])("rejects %s", async (_label, values) => {
    const variantId = await inventoryId();
    await expect(
      prisma.inventory.update({ where: { variantId }, data: values }),
    ).rejects.toThrow(/Inventory_bounds_check/);
  });

  test("accepts valid stock levels", async () => {
    const variantId = await inventoryId();
    await prisma.inventory.update({ where: { variantId }, data: { onHand: 3, reserved: 3 } });
    expect(await getInventory(SKU)).toEqual({ onHand: 3, reserved: 3 });
  });
});

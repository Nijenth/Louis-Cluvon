/**
 * Checkout transaction tests (ported from the quarantined
 * testCheckoutTransaction script), plus concurrency cases.
 */

import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";

import {
  createPendingOrder,
  CheckoutRejectedError,
} from "../../src/checkout/createPendingOrder.js";
import {
  createCustomer,
  getInventory,
  prisma,
  resetDatabase,
  setStock,
} from "./helpers.js";

const SKU = "LC01-M-SUI-007-CST-44";

async function rejectionStatus(promise: Promise<unknown>): Promise<number | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    if (error instanceof CheckoutRejectedError) {
      return error.httpStatus;
    }
    throw error;
  }
}

beforeEach(resetDatabase);

describe("createPendingOrder", () => {
  test("rejects an address the customer does not own, with no side effects", async () => {
    const customer = await createCustomer([{ sku: SKU, quantity: 1 }]);
    const before = await getInventory(SKU);

    const status = await rejectionStatus(
      createPendingOrder(customer.id, {
        addressId: randomUUID(),
        idempotencyKey: randomUUID(),
      }),
    );

    expect(status).toBe(404);
    expect(await prisma.order.count({ where: { userId: customer.id } })).toBe(0);
    expect(await prisma.cartItem.count({ where: { cartId: customer.cartId } })).toBe(1);
    expect(await getInventory(SKU)).toEqual(before);
  });

  test("rejects another customer's saved address", async () => {
    const owner = await createCustomer();
    const shopper = await createCustomer([{ sku: SKU, quantity: 1 }]);

    const status = await rejectionStatus(
      createPendingOrder(shopper.id, {
        addressId: owner.addressId,
        idempotencyKey: randomUUID(),
      }),
    );

    expect(status).toBe(404);
  });

  test("rejects an empty bag", async () => {
    const customer = await createCustomer();

    const status = await rejectionStatus(
      createPendingOrder(customer.id, {
        addressId: customer.addressId,
        idempotencyKey: randomUUID(),
      }),
    );

    expect(status).toBe(409);
  });

  test("creates an order from database prices, reserves stock and clears the bag", async () => {
    const variant = await setStock(SKU, 5);
    const customer = await createCustomer([{ sku: SKU, quantity: 2 }]);

    const result = await createPendingOrder(customer.id, {
      addressId: customer.addressId,
      idempotencyKey: randomUUID(),
    });

    expect(result.repeated).toBe(false);
    expect(result.order.status).toBe("PENDING_PAYMENT");

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: result.order.id },
      include: { items: true },
    });
    expect(order.userId).toBe(customer.id);
    expect(order.totalAmount).toBe(variant.priceAmount * 2);
    expect(order.shippingRecipientName).toBe("Test Customer");
    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toMatchObject({
      variantId: variant.id,
      quantity: 2,
      unitPriceAmount: variant.priceAmount,
      lineTotalAmount: variant.priceAmount * 2,
    });

    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 2 });
    expect(await prisma.cartItem.count({ where: { cartId: customer.cartId } })).toBe(0);
  });

  test("replays the same idempotency key without a second order or reservation", async () => {
    await setStock(SKU, 5);
    const customer = await createCustomer([{ sku: SKU, quantity: 1 }]);
    const input = { addressId: customer.addressId, idempotencyKey: randomUUID() };

    const first = await createPendingOrder(customer.id, input);
    const second = await createPendingOrder(customer.id, input);

    expect(second.repeated).toBe(true);
    expect(second.order.id).toBe(first.order.id);
    expect(await prisma.order.count({ where: { userId: customer.id } })).toBe(1);
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 1 });
  });

  test("rejects a reused key with a different delivery address", async () => {
    await setStock(SKU, 5);
    const customer = await createCustomer([{ sku: SKU, quantity: 1 }]);
    const idempotencyKey = randomUUID();
    await createPendingOrder(customer.id, { addressId: customer.addressId, idempotencyKey });

    const otherAddress = await prisma.customerAddress.create({
      data: {
        userId: customer.id,
        recipientName: "Someone Else",
        line1: "9 Other Road",
        city: "Elsewhere",
        postalCode: "111111",
        countryCode: "IN",
      },
    });

    const status = await rejectionStatus(
      createPendingOrder(customer.id, { addressId: otherAddress.id, idempotencyKey }),
    );

    expect(status).toBe(409);
    expect(await prisma.order.count({ where: { userId: customer.id } })).toBe(1);
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 1 });
  });

  test("rejects a reused key after the address was edited", async () => {
    await setStock(SKU, 5);
    const customer = await createCustomer([{ sku: SKU, quantity: 1 }]);
    const input = { addressId: customer.addressId, idempotencyKey: randomUUID() };
    await createPendingOrder(customer.id, input);

    await prisma.customerAddress.update({
      where: { id: customer.addressId },
      data: { line1: "2 Changed Street" },
    });

    expect(await rejectionStatus(createPendingOrder(customer.id, input))).toBe(409);
  });

  test("rolls back everything when stock is insufficient", async () => {
    await setStock(SKU, 1);
    const customer = await createCustomer([{ sku: SKU, quantity: 2 }]);

    const status = await rejectionStatus(
      createPendingOrder(customer.id, {
        addressId: customer.addressId,
        idempotencyKey: randomUUID(),
      }),
    );

    expect(status).toBe(409);
    expect(await prisma.order.count()).toBe(0);
    expect(await getInventory(SKU)).toEqual({ onHand: 1, reserved: 0 });
    expect(await prisma.cartItem.count({ where: { cartId: customer.cartId } })).toBe(1);
  });

  test("sells the last unit to exactly one of two concurrent customers", async () => {
    await setStock(SKU, 1);
    const first = await createCustomer([{ sku: SKU, quantity: 1 }]);
    const second = await createCustomer([{ sku: SKU, quantity: 1 }]);

    const outcomes = await Promise.allSettled(
      [first, second].map((customer) =>
        createPendingOrder(customer.id, {
          addressId: customer.addressId,
          idempotencyKey: randomUUID(),
        }),
      ),
    );

    const succeeded = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const rejected = outcomes.filter(
      (outcome): outcome is PromiseRejectedResult => outcome.status === "rejected",
    );

    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(CheckoutRejectedError);
    expect((rejected[0]?.reason as CheckoutRejectedError).httpStatus).toBe(409);
    expect(await prisma.order.count()).toBe(1);
    expect(await getInventory(SKU)).toEqual({ onHand: 1, reserved: 1 });
  });

  test("creates one order when the same request is submitted twice at once", async () => {
    await setStock(SKU, 5);
    const customer = await createCustomer([{ sku: SKU, quantity: 1 }]);
    const input = { addressId: customer.addressId, idempotencyKey: randomUUID() };

    const [a, b] = await Promise.all([
      createPendingOrder(customer.id, input),
      createPendingOrder(customer.id, input),
    ]);

    expect(a.order.id).toBe(b.order.id);
    expect([a.repeated, b.repeated].sort()).toEqual([false, true]);
    expect(await prisma.order.count()).toBe(1);
    expect(await getInventory(SKU)).toEqual({ onHand: 5, reserved: 1 });
  });
});

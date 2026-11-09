/**
 * FILE: tests/integration/helpers.ts
 * PURPOSE: Synthetic fixtures for integration tests.
 *
 * Only import this from test files. setup.ts must run first so the
 * application Prisma client connects to the runner-owned database.
 */

import { createHash, randomBytes } from "node:crypto";
import { inject } from "vitest";

import { prisma } from "../../src/db/prisma.js";
import { seedCatalog } from "../../prisma/catalog.js";
import { MARKER_TABLE } from "./testDatabase.js";

export { prisma };
export { TEST_ORIGIN } from "./constants.js";

const APPLICATION_TABLES = [
  "PaymentEvent",
  "OrderStatusChange",
  "StaffSession",
  "StaffUser",
  "OrderItem",
  "Order",
  "CartItem",
  "Cart",
  "AuthSession",
  "CustomerAddress",
  "User",
  "Inventory",
  "ProductImage",
  "NewsletterSubscriber",
  "ProductVariant",
  "Product",
];

// Empty every application table and re-import the catalog, with all
// products published. Re-checks the run marker through the application
// client before truncating anything.
export async function resetDatabase(): Promise<void> {
  const { marker } = inject("testDatabase");
  const rows = await prisma.$queryRawUnsafe<Array<{ marker: string }>>(
    `SELECT marker FROM ${MARKER_TABLE}`,
  );
  if (rows.length !== 1 || rows[0]?.marker !== marker) {
    throw new Error("Refusing to reset: this is not the runner-owned test database.");
  }

  const tables = APPLICATION_TABLES.map((name) => `"${name}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);

  await seedCatalog(prisma);
  await prisma.product.updateMany({ data: { isPublished: true } });
}

export async function setStock(sku: string, onHand: number, reserved = 0) {
  const variant = await prisma.productVariant.findUniqueOrThrow({
    where: { sku },
    select: { id: true, priceAmount: true },
  });
  await prisma.inventory.update({
    where: { variantId: variant.id },
    data: { onHand, reserved },
  });
  return variant;
}

export async function getInventory(sku: string) {
  const variant = await prisma.productVariant.findUniqueOrThrow({
    where: { sku },
    select: { inventory: { select: { onHand: true, reserved: true } } },
  });
  if (!variant.inventory) {
    throw new Error(`No inventory for ${sku}`);
  }
  return variant.inventory;
}

export type TestCustomer = {
  id: string;
  addressId: string;
  cartId: string;
  cookie: string;
};

// Create a customer with one address, a cart, and a valid login
// session. The password hash is deliberately unusable.
export async function createCustomer(
  cart: Array<{ sku: string; quantity: number }> = [],
): Promise<TestCustomer> {
  const variants = await Promise.all(
    cart.map(async ({ sku, quantity }) => {
      const variant = await prisma.productVariant.findUniqueOrThrow({
        where: { sku },
        select: { id: true },
      });
      return { variantId: variant.id, quantity };
    }),
  );

  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const user = await prisma.user.create({
    data: {
      email: `customer-${randomBytes(8).toString("hex")}@example.invalid`,
      passwordHash: `disabled-test-account-${randomBytes(16).toString("hex")}`,
      displayName: "Integration Test Customer",
      addresses: {
        create: {
          recipientName: "Test Customer",
          line1: "1 Test Street",
          city: "Test City",
          postalCode: "000000",
          countryCode: "IN",
        },
      },
      cart: { create: { items: { create: variants } } },
      sessions: {
        create: {
          tokenHash,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      },
    },
    select: {
      id: true,
      addresses: { select: { id: true } },
      cart: { select: { id: true } },
    },
  });

  const addressId = user.addresses[0]?.id;
  const cartId = user.cart?.id;
  if (!addressId || !cartId) {
    throw new Error("Test customer fixture was not created.");
  }

  return { id: user.id, addressId, cartId, cookie: `lc_auth=${token}` };
}

/**
 * FILE: tests/e2e/startDatabase.ts
 * PURPOSE: Start the disposable database for browser (Playwright) tests.
 *
 * Used by e2e/run.ts. Same isolation as the integration tests
 * (docs/adr/0001): a fresh PostgreSQL container, a random database
 * with a marker, and the committed migrations. The fictional catalog
 * is imported, published and given stock so every product can be
 * added to the bag.
 */

import { randomUUID } from "node:crypto";

import { PostgreSqlContainer } from "@testcontainers/postgresql";
import * as argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { seedCatalog } from "../../prisma/catalog.js";
import {
  assertNoAmbientDatabase,
  prepareTestDatabase,
  setupError,
  verifyTestDatabase,
  type TestDatabase,
} from "../integration/testDatabase.js";

const POSTGRES_IMAGE = "postgres:18-alpine";

export async function seedE2eData(database: TestDatabase): Promise<void> {
  await verifyTestDatabase(database);

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: database.uri }),
  });
  try {
    await seedCatalog(prisma);
    await prisma.product.updateMany({ data: { isPublished: true } });
    await prisma.inventory.updateMany({ data: { onHand: 25, reserved: 0 } });
    await seedStaffFixtures(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

// Synthetic staff account (a StaffUser, not a customer) and one paid order for the dashboard tests
// (e2e/tests/admin.spec.ts uses the same values). This database is
// thrown away after the run.
export const E2E_STAFF = { email: "staff@e2e.example.test", password: "e2e-staff-password-1234" };
export const E2E_PAID_ORDER = "LC-00000000000000E2";

async function seedStaffFixtures(prisma: PrismaClient): Promise<void> {
  await prisma.staffUser.create({
    data: {
      email: E2E_STAFF.email,
      displayName: "Store Staff",
      passwordHash: await argon2.hash(E2E_STAFF.password, { type: argon2.argon2id }),
    },
  });

  const buyer = await prisma.user.create({
    data: {
      email: "buyer@e2e.example.test",
      displayName: "Paid Customer",
      passwordHash: await argon2.hash(randomUUID(), { type: argon2.argon2id }),
    },
  });
  const variant = await prisma.productVariant.findFirstOrThrow({
    where: { product: { slug: "keystone-bag" } },
    include: { product: true },
  });
  await prisma.order.create({
    data: {
      orderNumber: E2E_PAID_ORDER,
      userId: buyer.id,
      status: "CONFIRMED",
      idempotencyKey: randomUUID(),
      currency: variant.currency,
      subtotalAmount: variant.priceAmount,
      totalAmount: variant.priceAmount,
      paidAt: new Date(),
      shippingRecipientName: "Paid Customer",
      shippingLine1: "1 Paid Street",
      shippingCity: "Chennai",
      shippingPostalCode: "600001",
      shippingCountryCode: "IN",
      items: {
        create: {
          variantId: variant.id,
          productName: variant.product.name,
          sku: variant.sku,
          selectedOptions: variant.options ?? {},
          quantity: 1,
          unitPriceAmount: variant.priceAmount,
          lineTotalAmount: variant.priceAmount,
        },
      },
    },
  });
}

export async function startE2eDatabase(): Promise<{
  database: TestDatabase;
  stop: () => Promise<void>;
}> {
  assertNoAmbientDatabase();

  let container;
  try {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  } catch (error) {
    throw setupError(
      "Could not start the PostgreSQL test container. Is Docker Desktop running? " +
        `(${(error as Error).message})`,
    );
  }

  try {
    const database = await prepareTestDatabase(container.getConnectionUri());
    await seedE2eData(database);
    return { database, stop: async () => void (await container.stop()) };
  } catch (error) {
    await container.stop();
    throw setupError(`Could not prepare the end-to-end database: ${(error as Error).message}`);
  }
}

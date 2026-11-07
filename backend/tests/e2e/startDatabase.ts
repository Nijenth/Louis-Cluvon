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

import { PostgreSqlContainer } from "@testcontainers/postgresql";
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
  } finally {
    await prisma.$disconnect();
  }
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

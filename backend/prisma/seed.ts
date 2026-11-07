/**
 * FILE: backend/prisma/seed.ts
 * PURPOSE: Import Louis Cluvon's fictional development catalog.
 *
 * Run with `npm run db:seed`. The import logic lives in
 * prisma/catalog.ts so the integration tests can reuse it.
 *
 * SAFETY:
 * - Existing products and variants are updated, not duplicated.
 * - Existing inventory quantities are preserved.
 * - New products start unpublished.
 * - New inventory quantities are SIMULATED, not real stock.
 */

// SECTION 1: LOAD ENVIRONMENT (this is an entry point)
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { seedCatalog } from "./catalog.js";

// SECTION 2: CONFIGURE THE DATABASE CONNECTION
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is missing from backend/.env");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

// SECTION 3: EXECUTE THE FULL CATALOG IMPORT
async function main() {
  await seedCatalog(prisma, { log: console.log });

  // Verify our database record counts.
  const productCount = await prisma.product.count();
  const variantCount = await prisma.productVariant.count();
  const inventoryCount = await prisma.inventory.count();

  console.log("Products in database:", productCount);
  console.log("Variants in database:", variantCount);
  console.log("Inventory records:", inventoryCount);
  console.log("Catalog seeding completed!");
}

// SECTION 4: ERROR HANDLING AND CLEANUP
main()
  .catch((error) => {
    console.error("Catalog seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    // Always release database connections.
    await prisma.$disconnect();
  });

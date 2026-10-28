
/**
 * FILE: prisma/seed.ts
 * PURPOSE: Import the fictional Keystone Bag catalog into PostgreSQL.
 *
 * Re-running this script updates product/variant details without
 * duplicating records or resetting existing inventory.
 */

// SECTION 1: IMPORTS
import "dotenv/config";
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

// SECTION 2: DEFINE THE EXPECTED JSON STRUCTURE
type Availability = "IN_STOCK" | "LOW_STOCK" | "SOLD_OUT";

type BagData = {
  slug: string;
  sku: string;
  name: string;
  department: "LEATHER_GOODS";
  description: string;
  category: { slug: string; name: string };
  collection: { slug: string; name: string };
  isNew: boolean;
  featuredRank: number;
  materials: string[];
  care: string[];
  variants: {
    sku: string;
    options: {
      COLOUR: string;
      SIZE: string;
      FINISH: string;
    };
    price: { amount: number; currency: string };
    availability: Availability;
  }[];
};

// SECTION 3: READ THE SOURCE FILE
// import.meta.url resolves the data folder relative to this script.
const file = new URL("./data/keystone-bag.json", import.meta.url);
const data = JSON.parse(readFileSync(file, "utf8")) as BagData;

// SECTION 4: DATABASE CONNECTION
// Never place passwords directly in source code.
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is missing from .env");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

// SECTION 5: DEMONSTRATION INVENTORY
// These are invented LOCAL DEVELOPMENT quantities.
// Claude's availability labels do not provide actual stock counts.
const demoStock: Record<Availability, number> = {
  IN_STOCK: 10,
  LOW_STOCK: 2,
  SOLD_OUT: 0,
};

// SECTION 6: SEED THE PRODUCT
async function main() {
  // Validate important source data before writing anything.
  const uniqueSkus = new Set(data.variants.map((v) => v.sku));

  if (
    data.slug !== "keystone-bag" ||
    data.variants.length !== 16 ||
    uniqueSkus.size !== 16
  ) {
    throw new Error("Unexpected Keystone Bag seed data.");
  }

  // Upsert means UPDATE an existing record or INSERT a new one.
  const product = await prisma.product.upsert({
    where: { slug: data.slug },
    update: {
      name: data.name,
      description: data.description,
      department: data.department,
      categorySlug: data.category.slug,
      categoryName: data.category.name,
      collectionSlug: data.collection.slug,
      collectionName: data.collection.name,
      featuredRank: data.featuredRank,
      isNew: data.isNew,
      materials: data.materials,
      care: data.care,
    },
    create: {
      slug: data.slug,
      sku: data.sku,
      name: data.name,
      description: data.description,
      department: data.department,
      categorySlug: data.category.slug,
      categoryName: data.category.name,
      collectionSlug: data.collection.slug,
      collectionName: data.collection.name,
      featuredRank: data.featuredRank,
      isNew: data.isNew,
      isPublished: false,
      materials: data.materials,
      care: data.care,
    },
  });

  console.log(`Product saved: ${product.name}`);

  // SECTION 7: CREATE OR UPDATE THE 16 VARIANTS
  for (const variant of data.variants) {
    await prisma.productVariant.upsert({
      where: { sku: variant.sku },

      // Existing variants retain their current inventory.
      update: {
        options: variant.options,
        priceAmount: variant.price.amount,
        currency: variant.price.currency,
      },

      // New variants get one initial inventory record.
      create: {
        sku: variant.sku,
        product: { connect: { id: product.id } },
        options: variant.options,
        priceAmount: variant.price.amount,
        currency: variant.price.currency,
        inventory: {
          create: {
            onHand: demoStock[variant.availability],
            reserved: 0,
          },
        },
      },
    });
  }

  // SECTION 8: VERIFY THE IMPORT
  const count = await prisma.productVariant.count({
    where: { productId: product.id },
  });

  console.log(`Variants in database: ${count}`);
  console.log("Keystone Bag seed completed successfully!");
}

// SECTION 9: RUN AND CLEAN UP
main()
  .catch((error) => {
    console.error("Database seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    // Close database connections even if seeding fails.
    await prisma.$disconnect();
  });
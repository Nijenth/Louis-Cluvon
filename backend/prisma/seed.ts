
/**
 * FILE: backend/prisma/seed.ts
 * PURPOSE: Import Louis Cluvon's fictional development catalog.
 *
 * SAFETY:
 * - Existing products and variants are updated, not duplicated.
 * - Existing inventory quantities are preserved.
 * - New products start unpublished.
 * - New inventory quantities are SIMULATED, not real stock.
 */

// SECTION 1: IMPORT DEPENDENCIES
import "dotenv/config";
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

// SECTION 2: DEFINE THE SOURCE DATA STRUCTURE
type Availability = "IN_STOCK" | "LOW_STOCK" | "SOLD_OUT";

type Department =
  | "WOMEN"
  | "MEN"
  | "LEATHER_GOODS"
  | "FOOTWEAR_ACCESSORIES";

type CatalogProduct = {
  slug: string;
  sku: string;
  name: string;
  description: string;
  department: Department;
  category: { slug: string; name: string };
  collection: { slug: string; name: string };
  isNew: boolean;
  featuredRank: number;
  materials: string[];
  care: string[];

  variants: {
    sku: string;
    options: Record<string, string>;
    price: {
      amount: number;
      currency: string;
    };
    availability: Availability;
  }[];
};

// SECTION 3: LIST OUR PRODUCT DATA FILES
// Add future catalog files here.
const productFiles = [
  "keystone-bag.json",
  "portico-blazer.json",
  "meridian-suit.json",
];

// SECTION 4: CONFIGURE THE DATABASE CONNECTION
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is missing from backend/.env");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

// SECTION 5: DEFINE SIMULATED STARTING INVENTORY
// These values are ONLY for local development.
const demoStock: Record<Availability, number> = {
  IN_STOCK: 10,
  LOW_STOCK: 2,
  SOLD_OUT: 0,
};

// SECTION 6: LOAD AND VALIDATE ONE JSON FILE
function loadProduct(filename: string): CatalogProduct {
  const path = new URL(`./data/${filename}`, import.meta.url);

  const data = JSON.parse(
    readFileSync(path, "utf8"),
  ) as CatalogProduct;

  // Protect against empty, malformed or incomplete seed data.
  if (
    !data.slug ||
    !data.sku ||
    !data.name ||
    !data.category?.slug ||
    !data.collection?.slug ||
    !Array.isArray(data.variants) ||
    data.variants.length === 0
  ) {
    throw new Error(`Invalid product data in ${filename}`);
  }

  // Every variant must have a distinct SKU.
  const skus = data.variants.map((variant) => variant.sku);

  if (new Set(skus).size !== skus.length) {
    throw new Error(`Duplicate variant SKU in ${filename}`);
  }

  // Prices must be valid integer minor-unit amounts.
  for (const variant of data.variants) {
    if (
      !variant.sku ||
      !variant.options ||
      !Number.isSafeInteger(variant.price?.amount) ||
      variant.price.amount < 0 ||
      variant.price.currency !== "USD" ||
      !Object.hasOwn(demoStock, variant.availability)
    ) {
      throw new Error(`Invalid variant in ${filename}`);
    }
  }

  return data;
}

// SECTION 7: INSERT OR UPDATE ONE PRODUCT
async function seedProduct(data: CatalogProduct) {
  // A transaction keeps each product import consistent.
  await prisma.$transaction(async (tx) => {
    const product = await tx.product.upsert({
      where: { slug: data.slug },

      // Update product information, but preserve publication status.
      update: {
        name: data.name,
        description: data.description,
        department: data.department,
        categorySlug: data.category.slug,
        categoryName: data.category.name,
        collectionSlug: data.collection.slug,
        collectionName: data.collection.name,
        isNew: data.isNew,
        featuredRank: data.featuredRank,
        materials: data.materials,
        care: data.care,
      },

      // Newly imported products begin as unpublished drafts.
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
        isNew: data.isNew,
        featuredRank: data.featuredRank,
        isPublished: false,
        materials: data.materials,
        care: data.care,
      },
    });

    // SECTION 8: IMPORT EACH PURCHASABLE VARIANT
    for (const variant of data.variants) {
      await tx.productVariant.upsert({
        where: { sku: variant.sku },

        // Preserve inventory on existing records.
        update: {
          options: variant.options,
          priceAmount: variant.price.amount,
          currency: variant.price.currency,
        },

        // Create inventory only when the variant is new.
        create: {
          sku: variant.sku,
          productId: product.id,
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
  });

  console.log(
    `Saved: ${data.name} (${data.variants.length} variants)`,
  );
}

// SECTION 9: EXECUTE THE FULL CATALOG IMPORT
async function main() {
  // Validate every product before writing anything.
  const products = productFiles.map(loadProduct);

  // Check that SKUs are unique across all three source files.
  const allVariantSkus = products.flatMap((product) =>
    product.variants.map((variant) => variant.sku),
  );

  if (new Set(allVariantSkus).size !== allVariantSkus.length) {
    throw new Error("Duplicate variant SKUs across catalog files");
  }

  for (const product of products) {
    await seedProduct(product);
  }

  // SECTION 10: VERIFY OUR DATABASE RECORD COUNTS
  const productCount = await prisma.product.count();
  const variantCount = await prisma.productVariant.count();
  const inventoryCount = await prisma.inventory.count();

  console.log("Products in database:", productCount);
  console.log("Variants in database:", variantCount);
  console.log("Inventory records:", inventoryCount);
  console.log("Catalog seeding completed!");
}

// SECTION 11: ERROR HANDLING AND CLEANUP
main()
  .catch((error) => {
    console.error("Catalog seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    // Always release database connections.
    await prisma.$disconnect();
  });

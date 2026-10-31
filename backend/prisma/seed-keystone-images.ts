// ============================================================
// LOUIS CLUVON — KEYSTONE BAG IMAGE SEED
//
// PURPOSE:
// Connect the existing front/back SVG drawings to the
// Keystone Bag product stored in PostgreSQL.
//
// This script does NOT reset products, variants, or inventory.
// ============================================================

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

// SECTION 1: DATABASE CONNECTION

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is missing.");
}

const adapter = new PrismaPg({
  connectionString: databaseUrl,
});

const prisma = new PrismaClient({ adapter });

// SECTION 2: IMAGE DATA
//
// 'src' is a browser URL, not a Windows filesystem path.
// The actual SVG files live in frontend/public/media/.

const images = [
  {
    role: "FRONT",
    src: "/media/products/lc01-l-bag-013/front.svg",
    altText: "Keystone Bag technical drawing, front view",
    position: 0,
  },
  {
    role: "BACK",
    src: "/media/products/lc01-l-bag-013/back.svg",
    altText: "Keystone Bag technical drawing, back view",
    position: 1,
  },
] as const;

// SECTION 3: SEED FUNCTION

async function main() {
  // Find the existing Keystone Bag in PostgreSQL.
  const product = await prisma.product.findUnique({
    where: {
      slug: "keystone-bag",
    },
  });

  // Never create orphaned image records.
  if (!product) {
    throw new Error("Keystone Bag product was not found.");
  }

  // Process each drawing individually.
  for (const image of images) {
    // Find records associated with this exact product and URL.
    const existing = await prisma.productImage.findMany({
      where: {
        productId: product.id,
        src: image.src,
      },
    });

    // An unexpected duplicate should be investigated, not
    // silently deleted or overwritten.
    if (existing.length > 1) {
      throw new Error(`Duplicate image records: ${image.src}`);
    }

    if (existing.length === 1) {
      // Keep the existing record but refresh its metadata.
      await prisma.productImage.update({
        where: {
          id: existing[0].id,
        },
        data: {
          role: image.role,
          altText: image.altText,
          position: image.position,
          colourCode: null,
        },
      });

      console.log(`Updated: ${image.role}`);
    } else {
      // Create a record only when this image does not exist.
      await prisma.productImage.create({
        data: {
          productId: product.id,
          role: image.role,
          src: image.src,
          altText: image.altText,
          colourCode: null,
          position: image.position,
        },
      });

      console.log(`Created: ${image.role}`);
    }
  }

  console.log("Keystone Bag image seed completed.");
}

// SECTION 4: ERROR HANDLING AND DISCONNECTION

main()
  .catch((error) => {
    console.error("Image seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
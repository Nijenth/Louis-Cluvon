/**
 * FILE: src/routes/products.ts
 * PURPOSE: Public product-detail API for Louis Cluvon.
 *
 * Example:
 * GET /api/products/keystone-bag
 *
 * SECURITY:
 * - Unpublished products are not returned.
 * - Internal inventory quantities remain private.
 */

// SECTION 1: IMPORTS
import { Router } from "express";
import { prisma } from "../db/prisma.js";

// SECTION 2: CREATE THE PRODUCT ROUTER
const router = Router();

// SECTION 3: GET ONE PRODUCT USING ITS SLUG
router.get("/:slug", async (req, res) => {
  // :slug is the variable part of the URL.
  // Example: /keystone-bag -> slug = "keystone-bag"
  const slug = req.params.slug;

  if (typeof slug !== "string") {
    res.status(400).json({ error: "Invalid product slug" });
    return;
  }

  try {
    // SECTION 4: FIND THE PRODUCT IN POSTGRESQL
    // Only published products may appear on the public API.
    const product = await prisma.product.findFirst({
      where: {
        slug,
        isPublished: true,
      },
      select: {
        name: true,
        slug: true,
        sku: true,
        description: true,
        department: true,
        categorySlug: true,
        categoryName: true,
        collectionSlug: true,
        collectionName: true,
        isNew: true,
        materials: true,
        care: true,

        // Fetch the product's purchasable configurations.
        variants: {
          orderBy: { sku: "asc" },
          select: {
            sku: true,
            options: true,
            priceAmount: true,
            currency: true,

            // Used only to calculate availability.
            inventory: {
              select: {
                onHand: true,
                reserved: true,
              },
            },
          },
        },
      },
    });

    // SECTION 5: HANDLE MISSING OR UNPUBLISHED PRODUCTS
    if (!product) {
      res.status(404).json({ error: "Product not found" });
      return;
    }

    // SECTION 6: BUILD A SAFE PUBLIC RESPONSE
    // Do not return Prisma records directly because they
    // contain fields customers should not see.
    const publicVariants = product.variants.map((variant) => {
      const available = Math.max(
        0,
        (variant.inventory?.onHand ?? 0) -
          (variant.inventory?.reserved ?? 0),
      );

      // Our development rule: 1-2 remaining = low stock.
      const availability =
        available === 0
          ? "SOLD_OUT"
          : available <= 2
            ? "LOW_STOCK"
            : "IN_STOCK";

      return {
        sku: variant.sku,
        options: variant.options,
        price: {
          amount: variant.priceAmount,
          currency: variant.currency,
        },
        availability,
      };
    });

    // SECTION 7: SEND JSON TO THE FRONTEND
    res.status(200).json({
      name: product.name,
      slug: product.slug,
      sku: product.sku,
      description: product.description,
      department: product.department,
      category: {
        slug: product.categorySlug,
        name: product.categoryName,
      },
      collection: {
        slug: product.collectionSlug,
        name: product.collectionName,
      },
      isNew: product.isNew,
      materials: product.materials,
      care: product.care,
      variants: publicVariants,
    });
  } catch (error) {
    // SECTION 8: HANDLE SERVER OR DATABASE FAILURES
    // Log the real error locally, but send a generic message.
    console.error("Product lookup failed:", error);

    res.status(500).json({
      error: "Unable to retrieve product",
    });
  }
});

// SECTION 9: EXPORT ROUTER
export default router;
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

// ============================================================
// SECTION: PRODUCT CATALOG API
// PURPOSE: Retrieve a paginated list of published products.
//
// Example:
// GET /api/products
// GET /api/products?page=1&limit=12
// ============================================================

router.get("/", async (req, res) => {
  // SECTION 1: READ PAGINATION PARAMETERS
  // Query parameters come from the URL after the ? symbol.
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 12);

  // SECTION: READ AND VALIDATE THE PRODUCT SEARCH TERM
// Example request: /api/products?search=keystone
const searchParam = req.query.search;

// Reject arrays, objects, or excessively long search terms.
if (
  searchParam !== undefined &&
  (typeof searchParam !== "string" || searchParam.length > 80)
) {
  res.status(400).json({
    error: "Invalid search parameter",
  });
  return;
}

// Remove accidental spaces around the customer's search.
const search = (searchParam ?? "").trim();

// ============================================================
// SECTION: DEPARTMENT AND CATEGORY FILTERS
// PURPOSE: Validate customer-selected catalog filters.
// ============================================================

// SECTION 1: SUPPORTED DEPARTMENTS
// These values correspond to our Department enum in schema.prisma.
const allowedDepartments = [
  "WOMEN",
  "MEN",
  "LEATHER_GOODS",
  "FOOTWEAR_ACCESSORIES",
] as const;

// SECTION 2: READ DEPARTMENT FROM THE URL
// Example: /api/products?department=LEATHER_GOODS
const requestedDepartment = req.query.department;

// Find the matching valid department.
// If there is no match, department will be undefined.
const department = allowedDepartments.find(
  (value) => value === requestedDepartment,
);

// Reject unsupported departments, including arrays or objects.
if (requestedDepartment !== undefined && !department) {
  res.status(400).json({
    error: "Invalid department filter",
  });
  return;
}

// SECTION 3: READ CATEGORY FROM THE URL
// Example: /api/products?category=handbags
const requestedCategory = req.query.category;

// Categories use lowercase URL-friendly slugs.
// Reject unexpected types, excessively long values,
// and invalid characters.
if (
  requestedCategory !== undefined &&
  (typeof requestedCategory !== "string" ||
    requestedCategory.length > 80 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(requestedCategory))
) {
  res.status(400).json({
    error: "Invalid category filter",
  });
  return;
}

const category =
  typeof requestedCategory === "string"
    ? requestedCategory
    : undefined;

// ============================================================
// SECTION: PRODUCT SORTING
// PURPOSE: Control the display order of catalog products.
// ============================================================

// SECTION 1: READ SORT OPTION
// Examples:
// /api/products?sort=name_asc
// /api/products?sort=name_desc
const requestedSort = req.query.sort;

// SECTION 2: VALIDATE SORT OPTION
// Only two alphabetical options are supported in this stage.
// Reject unknown values instead of silently ignoring them.
if (
  requestedSort !== undefined &&
  requestedSort !== "name_asc" &&
  requestedSort !== "name_desc"
) {
  res.status(400).json({
    error: "Invalid sort parameter",
  });
  return;
}

// SECTION 3: CHOOSE SORT DIRECTION
// Default to alphabetical A-Z when no sort is specified.
const nameDirection: "asc" | "desc" =
  requestedSort === "name_desc" ? "desc" : "asc";

// ============================================================
// SECTION: BUILD THE COMBINED DATABASE FILTER
// PURPOSE: Apply search, department and category together.
// ============================================================

const where = {
  // SECURITY: Never include unpublished products.
  isPublished: true,

  // SECTION 1: OPTIONAL DEPARTMENT FILTER
  // Example: LEATHER_GOODS
  ...(department ? { department } : {}),

  // SECTION 2: OPTIONAL CATEGORY FILTER
  // Example: handbags
  ...(category ? { categorySlug: category } : {}),

  // SECTION 3: OPTIONAL TEXT SEARCH
  // Match either the product name OR its description.
  ...(search
    ? {
        OR: [
          {
            name: {
              contains: search,
              mode: "insensitive" as const,
            },
          },
          {
            description: {
              contains: search,
              mode: "insensitive" as const,
            },
          },
        ],
      }
    : {}),
};

  // SECTION 2: VALIDATE INPUT
  // Prevent invalid or excessively large database queries.
  if (
    !Number.isSafeInteger(page) ||
    !Number.isSafeInteger(limit) ||
    page < 1 ||
    page > 10000 ||
    limit < 1 ||
    limit > 24
  ) {
    res.status(400).json({
      error: "Invalid pagination parameters",
    });
    return;
  }

  try {
    // SECTION 3: RETRIEVE PRODUCTS FROM POSTGRESQL
    // skip determines how many records to move past.
    // take determines how many records to retrieve.
    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: [
          { name: nameDirection },
          { slug: "asc" },
        ],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          name: true,
          slug: true,
          department: true,
          categoryName: true,
          isNew: true,

          // Variant prices determine the displayed starting price.
          variants: {
            select: {
              priceAmount: true,
              currency: true,

              // Internal values are used only for availability.
              inventory: {
                select: {
                  onHand: true,
                  reserved: true,
                },
              },
            },
          },
        },
      }),

      // Count all published products, not only this page.
      prisma.product.count({
        where,
      }),
    ]);

    // SECTION 4: TRANSFORM DATABASE RECORDS
    // Never return raw inventory quantities to customers.
    const items = products.map((product) => {
      // Find the cheapest variant.
      // Our current demonstration catalog uses USD.
      const cheapestVariant = [...product.variants].sort(
        (a, b) => a.priceAmount - b.priceAmount,
      )[0];

      // Does at least one variant have available stock?
      const isAvailable = product.variants.some((variant) => {
        const onHand = variant.inventory?.onHand ?? 0;
        const reserved = variant.inventory?.reserved ?? 0;

        return onHand - reserved > 0;
      });

      return {
        name: product.name,
        slug: product.slug,
        department: product.department,
        categoryName: product.categoryName,
        isNew: product.isNew,

        // Amounts use integer currency minor units.
        priceFrom: cheapestVariant
          ? {
              amount: cheapestVariant.priceAmount,
              currency: cheapestVariant.currency,
            }
          : null,

        // Public boolean, never an exact stock count.
        isAvailable,
      };
    });

    // SECTION 5: RETURN THE PAGINATED RESPONSE
    res.status(200).json({
      data: items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    // SECTION 6: DATABASE ERROR HANDLING
    // Keep internal error details off the public API.
    console.error("Product catalog lookup failed:", error);

    res.status(500).json({
      error: "Unable to retrieve product catalog",
    });
  }
});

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
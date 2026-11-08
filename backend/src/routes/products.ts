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
// Customer-facing names and colours for product options.
import { PRODUCT_OPTION_METADATA } from "../catalog/optionMetadata.js";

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
  // ============================================================
  // ============================================================
  // SECTION: VALIDATE PRODUCT SORTING
  // PURPOSE: Allow alphabetical and starting-price sorting.
  // ============================================================
  // ============================================================
  // SECTION: READ SORTING PARAMETER
  // PURPOSE: Retrieve the customer's requested catalog sort order.
  // ============================================================

  // Example URL: /api/products?sort=price_asc
  // req.query.sort contains the value "price_asc".
  const requestedSort = req.query.sort;

  if (
    requestedSort !== undefined &&
    requestedSort !== "name_asc" &&
    requestedSort !== "name_desc" &&
    requestedSort !== "price_asc" &&
    requestedSort !== "price_desc"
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
    // ============================================================
    // SECTION: RETRIEVE SORTED PRODUCT CATALOG
    // PURPOSE: Apply filters, sorting and pagination in the database.
    // ============================================================

    // SECTION 1: DEFINE THE PRODUCT FIELDS WE NEED
    // This selection is shared by both sorting approaches.
    const catalogSelect = {
      id: true,
      name: true,
      slug: true,
      department: true,
      categoryName: true,
      isNew: true,
      // The first gallery image, for the collection grid.
      images: {
        orderBy: { position: "asc" },
        take: 1,
        select: { src: true, altText: true },
      },
      variants: {
        select: {
          priceAmount: true,
          currency: true,
          inventory: {
            select: {
              onHand: true,
              reserved: true,
            },
          },
        },
      },
    } as const;

    // SECTION 2: DETERMINE SORTING STRATEGY
    const sortByPrice =
      requestedSort === "price_asc" ||
      requestedSort === "price_desc";

    // Products without variants have no starting price.
    // For price sorting, exclude them from results and counts.
    const catalogWhere = sortByPrice
      ? { ...where, variants: { some: {} } }
      : where;

    // SECTION 3: FETCH THE REQUESTED PAGE
    async function fetchCatalogPage() {
      // Standard alphabetical sorting.
      if (!sortByPrice) {
        return prisma.product.findMany({
          where: catalogWhere,
          orderBy: [
            { name: nameDirection },
            { slug: "asc" },
          ],
          skip: (page - 1) * limit,
          take: limit,
          select: catalogSelect,
        });
      }

      // SECTION 4: PRICE SORTING
      // Find each product's minimum variant price.
      // PostgreSQL sorts these groups BEFORE pagination.
      const priceDirection: "asc" | "desc" =
        requestedSort === "price_desc" ? "desc" : "asc";

      const rankedGroups = await prisma.productVariant.groupBy({
        by: ["productId"],

        // Apply our existing search, department, category
        // and publication filters to related products.
        where: {
          product: {
            is: catalogWhere,
          },
        },

        // MIN finds the cheapest variant of each product.
        _min: {
          priceAmount: true,
        },

        // Sort by the cheapest price.
        // Product ID breaks ties consistently.
        orderBy: [
          { _min: { priceAmount: priceDirection } },
          { productId: "asc" },
        ],

        skip: (page - 1) * limit,
        take: limit,
      });

      // SECTION 5: FETCH THE MATCHING PRODUCT DETAILS
      const ids = rankedGroups.map((group) => group.productId);

      if (ids.length === 0) {
        return [];
      }

      const records = await prisma.product.findMany({
        where: {
          ...catalogWhere,
          id: { in: ids },
        },
        select: catalogSelect,
      });

      // SECTION 6: RESTORE THE PRICE SORTING ORDER
      // An IN query does not guarantee the order of its IDs.
      const recordsById = new Map(
        records.map((product) => [product.id, product]),
      );

      return ids.flatMap((id) => {
        const product = recordsById.get(id);
        return product ? [product] : [];
      });
    }

    // SECTION 7: FETCH PAGE AND TOTAL COUNT
    // Count uses the same filters as the product query.
    const [products, total] = await Promise.all([
      fetchCatalogPage(),
      prisma.product.count({
        where: catalogWhere,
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
        image: product.images[0] ?? null,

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

        // ============================================================
        // SECTION: LOAD RELATED PRODUCT IMAGES
        //
        // PURPOSE:
        // Retrieve image records belonging to the selected product.
        //
        // Prisma uses our Product.images relationship to find them.
        // ============================================================

        images: {
          // SECTION 1: SORTING
          // Show images in their intended gallery order.
          // The ID provides consistent ordering when positions match.
          orderBy: [
            { position: "asc" },
            { id: "asc" },
          ],

          // SECTION 2: SELECT PUBLIC IMAGE FIELDS
          // Only retrieve information the storefront needs.
          select: {
            id: true,          // Unique image identifier
            role: true,        // FRONT, BACK, DETAIL, etc.
            src: true,         // Image file URL or path
            altText: true,     // Accessibility description
            colourCode: true,  // Optional colour association
            position: true,    // Image display order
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

    // ==========================================================
    // SECTION: BUILD PRODUCT OPTION METADATA
    //
    // PURPOSE:
    // Discover the option codes and available values from the
    // actual product variants, then add customer-friendly labels.
    //
    // This works for products with different option combinations.
    // ==========================================================

    // Map example:
    // "COLOUR" -> Set("IVO", "NOI", "ROS", "TAB")
    // "SIZE"   -> Set("S", "M")
    const optionValueMap = new Map<string, Set<string>>();

    // SECTION 1: Examine every variant belonging to this product.
    for (const variant of product.variants) {
      const rawOptions = variant.options;

      // Prisma's Json type can contain many JSON structures.
      // Our catalogue requires an object containing string values.
      if (
        rawOptions === null ||
        typeof rawOptions !== "object" ||
        Array.isArray(rawOptions)
      ) {
        throw new Error(`Invalid options for variant ${variant.sku}`);
      }

      // SECTION 2: Collect option values without duplicates.
      for (const [code, value] of Object.entries(rawOptions)) {
        if (typeof value !== "string") {
          throw new Error(`Invalid option ${code} for ${variant.sku}`);
        }

        const values = optionValueMap.get(code) ?? new Set<string>();

        values.add(value);
        optionValueMap.set(code, values);
      }
    }

    // SECTION 3: Convert collected codes into public metadata.
    const publicOptions = Array.from(
      optionValueMap,
      ([code, values]) => ({
        code,

        // Example: "FINISH" becomes "Hardware".
        label: PRODUCT_OPTION_METADATA[code]?.label ?? code,

        values: Array.from(values, (valueCode) => {
          const metadata =
            PRODUCT_OPTION_METADATA[code]?.values[valueCode];

          return {
            code: valueCode,
            label: metadata?.label ?? valueCode,
            hex: metadata?.hex ?? null,
          };
        }),
      }),
    );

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
      materials: product.materials,
      care: product.care,

      // Customer-facing options generated from this product's variants.
      options: publicOptions,

      // Keep the existing purchasable variants unchanged.
      variants: publicVariants,

      // ============================================================
      // SECTION: PRODUCT IMAGE API RESPONSE
      //
      // PURPOSE:
      // Return image metadata to the React storefront.
      // Images are already sorted by our Prisma query.
      // ============================================================

      images: product.images.map((image) => ({
        id: image.id,                // Image identifier
        role: image.role,            // Image type
        src: image.src,              // Where React loads the image
        altText: image.altText,      // Description for screen readers
        colourCode: image.colourCode,// Associated colour, if any
        position: image.position,    // Gallery order
      })),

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
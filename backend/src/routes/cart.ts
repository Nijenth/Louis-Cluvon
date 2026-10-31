/**
 * ============================================================
 * LOUIS CLUVON — SHOPPING CART API
 *
 * PURPOSE:
 * Retrieve shopping carts belonging to guest customers.
 *
 * SECURITY:
 * - Guest identification uses a secret cookie.
 * - PostgreSQL stores only its SHA-256 hash.
 * - Product prices always come from the database.
 * - Exact inventory quantities remain private.
 * ============================================================
 */

// SECTION 1: IMPORTS
import { Router } from "express";
// Hash existing guest tokens and generate new secure tokens.
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../db/prisma.js";

// SECTION 2: CREATE ROUTER
const router = Router();

// ============================================================
// SECTION 3: GET SHOPPING CART
//
// URL: GET /api/cart
//
// A visitor without a cart receives an empty shopping bag.
// This request never creates a new cart.
// ============================================================

router.get("/", async (req, res) => {
  try {
    // SECTION 3.1: READ THE GUEST COOKIE
    const token: unknown = req.cookies?.lc_guest_cart;

    // Guest tokens will be 32 random bytes encoded as hex.
    // Therefore, a valid token has exactly 64 hex characters.
    if (
      typeof token !== "string" ||
      !/^[a-f0-9]{64}$/.test(token)
    ) {
      res.status(200).json({ items: [] });
      return;
    }

    // SECTION 3.2: HASH THE TOKEN
    // Never search the database using the raw secret.
    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    // SECTION 3.3: FIND THE EXISTING CART
    const cart = await prisma.cart.findUnique({
      where: {
        guestTokenHash: tokenHash,
      },
      select: {
        expiresAt: true,

        items: {
          select: {
            id: true,
            quantity: true,

            variant: {
              select: {
                sku: true,
                options: true,
                priceAmount: true,
                currency: true,

                product: {
                  select: {
                    name: true,
                    slug: true,
                    isPublished: true,
                  },
                },

                inventory: {
                  select: {
                    onHand: true,
                    reserved: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    // SECTION 3.4: HANDLE MISSING OR EXPIRED CARTS
    if (!cart || cart.expiresAt <= new Date()) {
      res.status(200).json({ items: [] });
      return;
    }

    // SECTION 3.5: BUILD A SAFE PUBLIC RESPONSE
    const items = cart.items.map((item) => {
      const variant = item.variant;

      const available = Math.max(
        0,
        (variant.inventory?.onHand ?? 0) -
        (variant.inventory?.reserved ?? 0),
      );

      const availability =
        !variant.product.isPublished || available === 0
          ? "SOLD_OUT"
          : available <= 2
            ? "LOW_STOCK"
            : "IN_STOCK";

      return {
        id: item.id,
        sku: variant.sku,
        productName: variant.product.name,
        productSlug: variant.product.slug,
        options: variant.options,
        quantity: item.quantity,

        // Price is retrieved from PostgreSQL.
        unitPrice: {
          amount: variant.priceAmount,
          currency: variant.currency,
        },

        lineTotal: {
          amount: variant.priceAmount * item.quantity,
          currency: variant.currency,
        },

        availability,
      };
    });

    res.status(200).json({ items });
  } catch (error) {
    // Never expose internal database errors to customers.
    console.error("Cart lookup failed:", error);

    res.status(500).json({
      error: "Unable to retrieve shopping cart",
    });
  }
});

// ============================================================
// SECTION 4: ADD A PRODUCT TO THE GUEST SHOPPING CART
//
// METHOD: POST
// URL: /api/cart/items
//
// PURPOSE:
// 1. Validate the customer's request.
// 2. Find the authoritative product variant.
// 3. Check available inventory.
// 4. Find or create a guest shopping cart.
// 5. Save the selected variant and quantity.
// ============================================================

router.post("/items", async (req, res) => {
  // SECTION 4.1: CHECK REQUEST ORIGIN
  //
  // Reject unexpected browser origins to help protect
  // cookie-authenticated cart requests from CSRF.
  //
  // In production, configure STOREFRONT_ORIGIN to the
  // real storefront origin (including https://).
  const allowedOrigin =
    process.env.STOREFRONT_ORIGIN ??
    (process.env.NODE_ENV === "production"
      ? undefined
      : "http://localhost:5173");

  if (!allowedOrigin || req.get("origin") !== allowedOrigin) {
    res.status(403).json({ error: "Origin not allowed" });
    return;
  }

  // SECTION 4.2: VALIDATE REQUEST BODY
  if (!req.is("application/json")) {
    res.status(415).json({ error: "JSON request required" });
    return;
  }

  const body: unknown = req.body;

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const input = body as Record<string, unknown>;
  const { sku, quantity } = input;

  // SKU must be a nonempty string with a reasonable length.
  if (
    typeof sku !== "string" ||
    sku.length === 0 ||
    sku.length > 128
  ) {
    res.status(400).json({ error: "Invalid SKU" });
    return;
  }

  // Limit quantities for our initial cart implementation.
  if (
    typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 10
  ) {
    res.status(400).json({
      error: "Quantity must be an integer between 1 and 10",
    });
    return;
  }

  try {
    // SECTION 4.3: FIND THE ACTUAL PRODUCT VARIANT
    //
    // Never accept a price or inventory value from React.
    const variant = await prisma.productVariant.findUnique({
      where: { sku },
      select: {
        id: true,

        product: {
          select: {
            isPublished: true,
          },
        },

        inventory: {
          select: {
            onHand: true,
            reserved: true,
          },
        },
      },
    });

    // Unpublished products cannot be purchased.
    if (!variant || !variant.product.isPublished) {
      res.status(404).json({ error: "Product variant not found" });
      return;
    }

    // SECTION 4.4: CHECK AVAILABLE INVENTORY
    const available = Math.max(
      0,
      (variant.inventory?.onHand ?? 0) -
      (variant.inventory?.reserved ?? 0),
    );

    if (available < quantity) {
      res.status(409).json({
        error: "Insufficient stock",
      });
      return;
    }

    // SECTION 4.5: CHECK FOR AN EXISTING GUEST CART
    const rawToken: unknown = req.cookies?.lc_guest_cart;

    const existingToken =
      typeof rawToken === "string" &&
        /^[a-f0-9]{64}$/.test(rawToken)
        ? rawToken
        : null;

    const tokenHash = existingToken
      ? createHash("sha256").update(existingToken).digest("hex")
      : null;

    const existingCart = tokenHash
      ? await prisma.cart.findUnique({
        where: { guestTokenHash: tokenHash },
        select: {
          id: true,
          expiresAt: true,
        },
      })
      : null;

    const activeCart =
      existingCart && existingCart.expiresAt > new Date()
        ? existingCart
        : null;

    // SECTION 4.6: CREATE A NEW CART IF NECESSARY
    if (!activeCart) {
      // Generate a cryptographically random guest token.
      const newToken = randomBytes(32).toString("hex");

      const newTokenHash = createHash("sha256")
        .update(newToken)
        .digest("hex");

      const sevenDays = 7 * 24 * 60 * 60 * 1000;

      // Create the cart and its first item together.
      await prisma.cart.create({
        data: {
          guestTokenHash: newTokenHash,
          expiresAt: new Date(Date.now() + sevenDays),

          items: {
            create: {
              variantId: variant.id,
              quantity,
            },
          },
        },
      });

      // Send the secret token in a protected cookie.
      // JavaScript in the browser cannot read HttpOnly cookies.
      res.cookie("lc_guest_cart", newToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/api/cart",
        maxAge: sevenDays,
      });

      res.status(201).json({
        message: "Added to bag",
        sku,
        quantity,
      });

      return;
    }

    // SECTION 4.7: UPDATE AN EXISTING CART
    const existingItem = await prisma.cartItem.findUnique({
      where: {
        cartId_variantId: {
          cartId: activeCart.id,
          variantId: variant.id,
        },
      },
      select: {
        quantity: true,
      },
    });

    const newQuantity =
      (existingItem?.quantity ?? 0) + quantity;

    // Validate the total requested quantity.
    if (newQuantity > 10 || newQuantity > available) {
      res.status(409).json({
        error: "Requested quantity exceeds available stock or cart limit",
      });
      return;
    }

    // Create an item or increment its existing quantity.
    const savedItem = await prisma.cartItem.upsert({
      where: {
        cartId_variantId: {
          cartId: activeCart.id,
          variantId: variant.id,
        },
      },

      create: {
        cartId: activeCart.id,
        variantId: variant.id,
        quantity,
      },

      update: {
        quantity: {
          increment: quantity,
        },
      },

      select: {
        quantity: true,
      },
    });

    // SECTION 4.8: RETURN SUCCESS
    res.status(200).json({
      message: "Added to bag",
      sku,
      quantity: savedItem.quantity,
    });
  } catch (error) {
    // Avoid exposing internal Prisma details to customers.
    console.error("Add to bag failed:", error);

    res.status(500).json({
      error: "Unable to add product to bag",
    });
  }
});

// ============================================================
// SECTION 5: UPDATE SHOPPING CART ITEM QUANTITY
//
// METHOD: PATCH
// URL: /api/cart/items/:itemId
//
// PURPOSE:
// - Verify the guest owns the cart item.
// - Validate the requested quantity.
// - Check current inventory.
// - Replace the cart item's quantity.
// ============================================================

router.patch("/items/:itemId", async (req, res) => {
  // SECTION 5.1: ORIGIN PROTECTION
  // Match the origin policy used by our POST endpoint.

  const allowedOrigin =
    process.env.STOREFRONT_ORIGIN ??
    (process.env.NODE_ENV === "production"
      ? undefined
      : "http://localhost:5173");

  if (!allowedOrigin || req.get("origin") !== allowedOrigin) {
    res.status(403).json({ error: "Origin not allowed" });
    return;
  }

  // SECTION 5.2: VALIDATE REQUEST FORMAT

  if (!req.is("application/json")) {
    res.status(415).json({ error: "JSON request required" });
    return;
  }

  const body: unknown = req.body;

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { quantity } = body as Record<string, unknown>;
  const itemId = req.params.itemId;

  if (typeof itemId !== "string" || !itemId) {
    res.status(400).json({ error: "Invalid cart item ID" });
    return;
  }

  // Quantity must be a whole number between 1 and 10.
  // Removing an item will use DELETE, not quantity 0.

  if (
    typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 10
  ) {
    res.status(400).json({
      error: "Quantity must be an integer between 1 and 10",
    });
    return;
  }

  // SECTION 5.3: IDENTIFY THE GUEST

  const token: unknown = req.cookies?.lc_guest_cart;

  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token)
  ) {
    res.status(401).json({ error: "Guest cart not found" });
    return;
  }

  const tokenHash = createHash("sha256")
    .update(token)
    .digest("hex");

  try {
    // SECTION 5.4: FIND THE GUEST'S ACTIVE CART

    const cart = await prisma.cart.findUnique({
      where: { guestTokenHash: tokenHash },
      select: {
        id: true,
        expiresAt: true,
      },
    });

    if (!cart || cart.expiresAt <= new Date()) {
      res.status(401).json({ error: "Guest cart expired or missing" });
      return;
    }

    // SECTION 5.5: VERIFY CART ITEM OWNERSHIP
    //
    // A customer must not be able to update another
    // customer's cart simply by knowing the item ID.

    const item = await prisma.cartItem.findFirst({
      where: {
        id: itemId,
        cartId: cart.id,
      },

      select: {
        id: true,

        variant: {
          select: {
            sku: true,

            product: {
              select: {
                isPublished: true,
              },
            },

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

    if (!item) {
      res.status(404).json({ error: "Cart item not found" });
      return;
    }

    // SECTION 5.6: CHECK PRODUCT AVAILABILITY

    if (!item.variant.product.isPublished) {
      res.status(409).json({
        error: "Product is no longer available",
      });
      return;
    }

    const available = Math.max(
      0,
      (item.variant.inventory?.onHand ?? 0) -
      (item.variant.inventory?.reserved ?? 0),
    );

    if (quantity > available) {
      res.status(409).json({
        error: "Requested quantity exceeds available stock",
      });
      return;
    }

    // SECTION 5.7: UPDATE THE EXISTING CART ITEM
    //
    // Include cartId in the write condition as an additional
    // ownership safeguard.

    const result = await prisma.cartItem.updateMany({
      where: {
        id: itemId,
        cartId: cart.id,
      },

      data: {
        quantity,
      },
    });

    if (result.count !== 1) {
      res.status(404).json({ error: "Cart item not found" });
      return;
    }

    // SECTION 5.8: RETURN SUCCESS

    res.status(200).json({
      message: "Cart quantity updated",
      sku: item.variant.sku,
      quantity,
    });
  } catch (error) {
    console.error("Cart quantity update failed:", error);

    res.status(500).json({
      error: "Unable to update cart quantity",
    });
  }
});

// ============================================================
// SECTION 6: REMOVE SHOPPING CART ITEM
//
// METHOD: DELETE
// URL: /api/cart/items/:itemId
//
// PURPOSE:
// Remove an item only when it belongs to the guest's cart.
// ============================================================

router.delete("/items/:itemId", async (req, res) => {
  // SECTION 6.1: CHECK REQUEST ORIGIN
  // Use the same policy as POST and PATCH.

  const allowedOrigin =
    process.env.STOREFRONT_ORIGIN ??
    (process.env.NODE_ENV === "production"
      ? undefined
      : "http://localhost:5173");

  if (!allowedOrigin || req.get("origin") !== allowedOrigin) {
    res.status(403).json({ error: "Origin not allowed" });
    return;
  }

  // SECTION 6.2: VALIDATE THE ITEM ID

  const itemId = req.params.itemId;

  if (typeof itemId !== "string" || !itemId) {
    res.status(400).json({ error: "Invalid cart item ID" });
    return;
  }

  // SECTION 6.3: IDENTIFY THE GUEST

  const token: unknown = req.cookies?.lc_guest_cart;

  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token)
  ) {
    res.status(401).json({ error: "Guest cart not found" });
    return;
  }

  const tokenHash = createHash("sha256")
    .update(token)
    .digest("hex");

  try {
    // SECTION 6.4: FIND THE GUEST'S ACTIVE CART

    const cart = await prisma.cart.findUnique({
      where: {
        guestTokenHash: tokenHash,
      },
      select: {
        id: true,
        expiresAt: true,
      },
    });

    if (!cart || cart.expiresAt <= new Date()) {
      res.status(401).json({
        error: "Guest cart expired or missing",
      });
      return;
    }

    // SECTION 6.5: DELETE ONLY AN ITEM OWNED BY THIS CART
    //
    // Checking both the item ID and cart ID prevents
    // one guest from deleting another guest's items.

    const result = await prisma.cartItem.deleteMany({
      where: {
        id: itemId,
        cartId: cart.id,
      },
    });

    if (result.count === 0) {
      res.status(404).json({
        error: "Cart item not found",
      });
      return;
    }

    // SECTION 6.6: RETURN SUCCESS

    res.status(200).json({
      message: "Item removed from bag",
    });
  } catch (error) {
    console.error("Cart item removal failed:", error);

    res.status(500).json({
      error: "Unable to remove cart item",
    });
  }
});

// SECTION 4: EXPORT ROUTER
export default router;
/**
 * ============================================================
 * LOUIS CLUVON — SHOPPING CART API
 *
 * PURPOSE:
 * Retrieve carts belonging to guests or authenticated customers.
 *
 * CURRENT LESSON SCOPE:
 * - GET supports verified customer sessions and guest cookies.
 * - POST, PATCH, DELETE still operate on guest carts only.
 *
 * SECURITY:
 * - Guest identification uses a secret HttpOnly cookie.
 * - Registered customers are verified by their login session.
 * - PostgreSQL stores hashes of guest tokens, not raw tokens.
 * - Product prices always come from the database.
 * - Exact inventory quantities remain private.
 * ============================================================
 */

// SECTION 1: IMPORTS
import { Router } from "express";
// Hash existing guest tokens and generate new secure tokens.
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../db/prisma.js";

// ============================================================
// SECTION: CUSTOMER CART AUTHENTICATION
//
// PURPOSE:
// Identify logged-in customers using their verified session.
// Never trust a userId supplied by the browser.
// ============================================================
import { resolveCustomerId } from "../auth/customerSession.js";
// ============================================================
// SECTION: GUEST-TO-CUSTOMER CART MERGING
//
// PURPOSE:
// Reuse the transaction-based cart-merge service.
// Keep database-merging logic separate from Express routes.
// ============================================================

import {
  mergeGuestCartForCustomer,
  CartMergeConflictError,
} from "../cart/mergeGuestCart.js";

// ============================================================
// SECTION: CUSTOMER CART CONCURRENCY PROTECTION
//
// PURPOSE:
// Coordinate authenticated cart mutations with checkout.
// ============================================================

import { withCustomerCartLock } from "../cart/withCustomerCartLock.js";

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
    // ========================================================
    // SECTION 3.1: IDENTIFY THE SHOPPER
    //
    // Registered customers are identified through a verified
    // authentication session, not a browser-supplied user ID.
    // ========================================================
    const customerId = await resolveCustomerId(req);


    // ========================================================
    // SECTION 3.2: IDENTIFY A GUEST WHEN NOT LOGGED IN
    //
    // Only use the guest cookie when no valid customer
    // authentication session exists.
    // ========================================================
    let guestTokenHash: string | null = null;
    if (!customerId) {
      const token: unknown = req.cookies?.lc_guest_cart;
      if (typeof token === "string" &&
        /^[a-f0-9]{64}$/.test(token)) {
        guestTokenHash = createHash("sha256")
          .update(token)
          .digest("hex");
      }
    }
    // ========================================================
    // SECTION 3.3: CHOOSE THE DATABASE CART OWNER
    //
    // Logged in -> Find cart by customer ID.
    // Guest     -> Find cart by hashed guest token.
    // Neither   -> Return an empty shopping bag.
    // ========================================================
    const cartWhere = customerId
      ? { userId: customerId }
      : guestTokenHash
        ? { guestTokenHash }
        : null;
    if (!cartWhere) {
      res.status(200).json({ items: [] });
      return;
    }
    // SECTION 3.4: LOAD THE CART BELONGING TO THIS SHOPPER
    // cartWhere contains either a verified userId or
    // a hashed guest token.
    const cart = await prisma.cart.findUnique({
      where: cartWhere,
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
    // ============================================================
    // SECTION 3.5: VALIDATE CART EXISTENCE AND EXPIRATION
    //
    // Guest carts must have an unexpired expiration date.
    // Authenticated customer carts do not use guest expiration.
    // ============================================================
    if (!cart ||
      (!customerId &&
        (cart.expiresAt === null || cart.expiresAt <= new Date()))) {
      res.status(200).json({ items: [] });
      return;
    }
    // SECTION 3.6: BUILD A SAFE PUBLIC RESPONSE
    const items = cart.items.map((item) => {
      const variant = item.variant;
      const available = Math.max(0, (variant.inventory?.onHand ?? 0) -
        (variant.inventory?.reserved ?? 0));
      const availability = !variant.product.isPublished || available === 0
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
  }
  catch (error) {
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
  const allowedOrigin = process.env.STOREFRONT_ORIGIN ??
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
  if (typeof body !== "object" ||
    body === null ||
    Array.isArray(body)) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const input = body as Record<string, unknown>;
  const { sku, quantity } = input;
  // SKU must be a nonempty string with a reasonable length.
  if (typeof sku !== "string" ||
    sku.length === 0 ||
    sku.length > 128) {
    res.status(400).json({ error: "Invalid SKU" });
    return;
  }
  // Limit quantities for our initial cart implementation.
  if (typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 10) {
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
    const available = Math.max(0, (variant.inventory?.onHand ?? 0) -
      (variant.inventory?.reserved ?? 0));
    if (available < quantity) {
      res.status(409).json({
        error: "Insufficient stock",
      });
      return;
    }


    // ============================================================
    // SECTION 4.5: IDENTIFY AUTHENTICATED CUSTOMER
    //
    // PURPOSE:
    // Customers with a verified login session use their
    // persistent account cart.
    //
    // Guests continue to the existing guest-cart code below.
    //
    // SECURITY:
    // Never accept userId from the request body.
    // ============================================================

    const customerId = await resolveCustomerId(req);


    // ==========================================================
    // SECTION 4.5: AUTHENTICATED CUSTOMER CART MUTATION
    //
    // PURPOSE:
    // Serialize cart changes with checkout and guest-cart merge.
    //
    // CRITICAL:
    // Every database read and write in this branch uses tx.
    // Guest-cart operations below remain unchanged.
    // ==========================================================

    if (customerId) {

      // --------------------------------------------------------
      // SECTION 4.5.1: ACQUIRE CUSTOMER TRANSACTION LOCK
      // --------------------------------------------------------

      const result = await withCustomerCartLock(
        customerId,
        async (tx) => {

          // ----------------------------------------------------
          // SECTION 4.5.2: RECHECK PRODUCT AND INVENTORY
          //
          // Do not rely only on the earlier stock check.
          // Inventory may change between requests.
          // ----------------------------------------------------

          const freshVariant =
            await tx.productVariant.findUnique({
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

          if (
            !freshVariant ||
            !freshVariant.product.isPublished
          ) {
            return {
              status: 404,
              body: {
                error: "Product variant not found",
              },
            };
          }

          const freshAvailable = Math.max(
            0,
            (freshVariant.inventory?.onHand ?? 0) -
            (freshVariant.inventory?.reserved ?? 0),
          );

          if (freshAvailable < quantity) {
            return {
              status: 409,
              body: {
                error: "Insufficient stock",
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 4.5.3: FIND CUSTOMER'S PERSISTENT CART
          // ----------------------------------------------------

          const customerCart = await tx.cart.findUnique({
            where: {
              userId: customerId,
            },

            select: {
              id: true,
            },
          });

          // ----------------------------------------------------
          // SECTION 4.5.4: CREATE CART IF CUSTOMER HAS NONE
          //
          // The new cart and its first item are created
          // within the locked transaction.
          // ----------------------------------------------------

          if (!customerCart) {
            await tx.cart.create({
              data: {
                userId: customerId,

                items: {
                  create: {
                    variantId: freshVariant.id,
                    quantity,
                  },
                },
              },
            });

            return {
              status: 201,
              body: {
                message: "Added to bag",
                sku,
                quantity,
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 4.5.5: READ EXISTING VARIANT QUANTITY
          //
          // This read occurs while holding the customer lock.
          // ----------------------------------------------------

          const existingItem =
            await tx.cartItem.findUnique({
              where: {
                cartId_variantId: {
                  cartId: customerCart.id,
                  variantId: freshVariant.id,
                },
              },

              select: {
                quantity: true,
              },
            });

          const newQuantity =
            (existingItem?.quantity ?? 0) + quantity;

          // ----------------------------------------------------
          // SECTION 4.5.6: VALIDATE COMBINED QUANTITY
          //
          // Enforce our existing 10-unit cart limit
          // and the current available inventory.
          // ----------------------------------------------------

          if (
            newQuantity > 10 ||
            newQuantity > freshAvailable
          ) {
            return {
              status: 409,
              body: {
                error:
                  "Requested quantity exceeds available stock or cart limit",
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 4.5.7: CREATE OR INCREMENT CART ITEM
          //
          // The read, validation, and write all belong
          // to the same locked transaction.
          // ----------------------------------------------------

          const savedItem = await tx.cartItem.upsert({
            where: {
              cartId_variantId: {
                cartId: customerCart.id,
                variantId: freshVariant.id,
              },
            },

            create: {
              cartId: customerCart.id,
              variantId: freshVariant.id,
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

          // ----------------------------------------------------
          // SECTION 4.5.8: RETURN SUCCESS RESULT
          // ----------------------------------------------------

          return {
            status: 200,
            body: {
              message: "Added to bag",
              sku,
              quantity: savedItem.quantity,
            },
          };
        },
      );

      // --------------------------------------------------------
      // SECTION 4.5.9: SEND HTTP RESPONSE
      //
      // This happens after the transaction finishes.
      // --------------------------------------------------------

      res.status(result.status).json(result.body);

      return;
    }


    // ============================================================
    // SECTION 4.6: CONTINUE TO EXISTING GUEST-CART LOGIC
    //
    // This point is reached only when the shopper is not
    // authenticated. Keep the original guest-cart code below.
    // ============================================================



    // SECTION 4.5: CHECK FOR AN EXISTING GUEST CART
    const rawToken: unknown = req.cookies?.lc_guest_cart;
    const existingToken = typeof rawToken === "string" &&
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
    // SECTION: VALIDATE EXISTING GUEST CART
    // Reuse the cart only when its expiration exists
    // and has not passed.
    const activeCart = existingCart &&
      existingCart.expiresAt !== null &&
      existingCart.expiresAt > new Date()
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
    const newQuantity = (existingItem?.quantity ?? 0) + quantity;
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
  }
  catch (error) {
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
  const allowedOrigin = process.env.STOREFRONT_ORIGIN ??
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
  if (typeof body !== "object" ||
    body === null ||
    Array.isArray(body)) {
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
  if (typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 10) {
    res.status(400).json({
      error: "Quantity must be an integer between 1 and 10",
    });
    return;
  }

  // ============================================================
  // SECTION 5.3: IDENTIFY CART OWNER
  //
  // PURPOSE:
  // Support both registered customers and guest shoppers.
  //
  // SECURITY:
  // Authenticated customers are identified through their
  // verified session. Never trust a userId from React.
  // ============================================================

  try {
    const customerId = await resolveCustomerId(req);

    // ==========================================================
    // SECTION 5.3.1: AUTHENTICATED CUSTOMER PATCH
    //
    // PURPOSE:
    // Protect cart quantity changes from concurrent checkout
    // and other authenticated cart mutations.
    //
    // IMPORTANT:
    // The customer's cart must be read and modified using
    // the same transaction client (tx).
    //
    // Guest shoppers continue to the existing code below.
    // ==========================================================

    if (customerId) {

      // --------------------------------------------------------
      // SECTION 5.3.2: ACQUIRE CUSTOMER TRANSACTION LOCK
      // --------------------------------------------------------

      const result = await withCustomerCartLock(
        customerId,
        async (tx) => {

          // ----------------------------------------------------
          // SECTION 5.3.3: FIND THE CUSTOMER'S CART
          //
          // userId comes from the authenticated session.
          // ----------------------------------------------------

          const customerCart = await tx.cart.findUnique({
            where: {
              userId: customerId,
            },
            select: {
              id: true,
            },
          });

          if (!customerCart) {
            return {
              status: 404,
              body: {
                error: "Shopping cart not found or expired",
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 5.3.4: VERIFY CART ITEM OWNERSHIP
          //
          // The item must belong to this customer's cart.
          // Knowing another customer's item ID is insufficient.
          // ----------------------------------------------------

          const item = await tx.cartItem.findFirst({
            where: {
              id: itemId,
              cartId: customerCart.id,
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
            return {
              status: 404,
              body: {
                error: "Cart item not found",
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 5.3.5: VERIFY PRODUCT AVAILABILITY
          //
          // Unpublished products cannot be purchased.
          // ----------------------------------------------------

          if (!item.variant.product.isPublished) {
            return {
              status: 409,
              body: {
                error: "Product is no longer available",
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 5.3.6: CALCULATE AVAILABLE STOCK
          //
          // Available = onHand - reserved.
          //
          // This validates the cart quantity, but it does not
          // reserve inventory. Checkout will handle reservations.
          // ----------------------------------------------------

          const available = Math.max(
            0,
            (item.variant.inventory?.onHand ?? 0) -
            (item.variant.inventory?.reserved ?? 0),
          );

          if (quantity > available) {
            return {
              status: 409,
              body: {
                error: "Requested quantity exceeds available stock",
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 5.3.7: UPDATE CART ITEM QUANTITY
          //
          // SECURITY:
          // Keep cartId in the update condition.
          //
          // CONCURRENCY:
          // This write occurs while holding the customer lock.
          // ----------------------------------------------------

          const updated = await tx.cartItem.updateMany({
            where: {
              id: itemId,
              cartId: customerCart.id,
            },

            data: {
              quantity,
            },
          });

          if (updated.count !== 1) {
            return {
              status: 404,
              body: {
                error: "Cart item not found",
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 5.3.8: RETURN SUCCESS
          // ----------------------------------------------------

          return {
            status: 200,
            body: {
              message: "Cart quantity updated",
              sku: item.variant.sku,
              quantity,
            },
          };
        },
      );

      // --------------------------------------------------------
      // SECTION 5.3.9: SEND RESPONSE AFTER TRANSACTION
      //
      // The lock has been released when this completes.
      // --------------------------------------------------------

      res.status(result.status).json(result.body);

      return;
    }

    // ==========================================================
    // SECTION 5.4: FIND THE SHOPPER'S CART
    //
    // Registered customer -> Look up by verified userId.
    // Guest shopper       -> Look up by hashed guest token.
    // ==========================================================

    let cart: {
      id: string;
      expiresAt: Date | null;
    } | null = null;

    if (customerId) {

      // SECTION 5.4.1: AUTHENTICATED CUSTOMER CART

      cart = await prisma.cart.findUnique({
        where: {
          userId: customerId,
        },
        select: {
          id: true,
          expiresAt: true,
        },
      });

    } else {

      // SECTION 5.4.2: GUEST CART IDENTIFICATION

      const token: unknown = req.cookies?.lc_guest_cart;

      if (
        typeof token !== "string" ||
        !/^[a-f0-9]{64}$/.test(token)
      ) {
        res.status(401).json({
          error: "Guest cart not found",
        });
        return;
      }

      // Hash the secret before looking it up in PostgreSQL.
      const tokenHash = createHash("sha256")
        .update(token)
        .digest("hex");

      cart = await prisma.cart.findUnique({
        where: {
          guestTokenHash: tokenHash,
        },
        select: {
          id: true,
          expiresAt: true,
        },
      });
    }

    // ==========================================================
    // SECTION 5.4.3: VALIDATE CART
    //
    // Customer carts do not expire like guest carts.
    // Guest carts must still have a future expiration date.
    // ==========================================================

    if (
      !cart ||
      (
        !customerId &&
        (cart.expiresAt === null || cart.expiresAt <= new Date())
      )
    ) {
      res.status(customerId ? 404 : 401).json({
        error: "Shopping cart not found or expired",
      });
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
    const available = Math.max(0, (item.variant.inventory?.onHand ?? 0) -
      (item.variant.inventory?.reserved ?? 0));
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
  }
  catch (error) {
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
  const allowedOrigin = process.env.STOREFRONT_ORIGIN ??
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


  // ============================================================
  // SECTION 6.3: IDENTIFY THE CART OWNER
  //
  // PURPOSE:
  // Support item deletion from both guest and customer carts.
  //
  // SECURITY:
  // Never trust userId or cartId supplied by the frontend.
  // ============================================================

  try {
    const customerId = await resolveCustomerId(req);


    // ==========================================================
    // SECTION 6.3.1: AUTHENTICATED CUSTOMER DELETE
    //
    // PURPOSE:
    // Prevent cart-item deletion from racing with checkout
    // or other authenticated cart mutations.
    //
    // SECURITY:
    // Only delete items belonging to the authenticated
    // customer's own shopping cart.
    //
    // Guest shoppers continue to the existing logic below.
    // ==========================================================

    if (customerId) {

      // --------------------------------------------------------
      // SECTION 6.3.2: ACQUIRE CUSTOMER TRANSACTION LOCK
      // --------------------------------------------------------

      const result = await withCustomerCartLock(
        customerId,
        async (tx) => {

          // ----------------------------------------------------
          // SECTION 6.3.3: FIND CUSTOMER'S CART
          //
          // The account ID comes from the verified session.
          // ----------------------------------------------------

          const customerCart = await tx.cart.findUnique({
            where: {
              userId: customerId,
            },

            select: {
              id: true,
            },
          });

          if (!customerCart) {
            return {
              status: 404,
              body: {
                error: "Shopping cart not found or expired",
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 6.3.4: DELETE ONLY THE CUSTOMER'S ITEM
          //
          // SECURITY:
          // Both itemId and cartId must match.
          //
          // CONCURRENCY:
          // Use tx, not the global prisma client.
          // ----------------------------------------------------

          const deleted = await tx.cartItem.deleteMany({
            where: {
              id: itemId,
              cartId: customerCart.id,
            },
          });

          // ----------------------------------------------------
          // SECTION 6.3.5: HANDLE UNKNOWN OR FOREIGN ITEM
          // ----------------------------------------------------

          if (deleted.count !== 1) {
            return {
              status: 404,
              body: {
                error: "Cart item not found",
              },
            };
          }

          // ----------------------------------------------------
          // SECTION 6.3.6: RETURN SUCCESS
          // ----------------------------------------------------

          return {
            status: 200,
            body: {
              message: "Item removed from bag",
            },
          };
        },
      );

      // --------------------------------------------------------
      // SECTION 6.3.7: SEND RESPONSE AFTER TRANSACTION
      // --------------------------------------------------------

      res.status(result.status).json(result.body);

      return;
    }



    // ==========================================================
    // SECTION 6.4: FIND THE SHOPPER'S CART
    //
    // Registered customer -> Verified account ID.
    // Guest shopper       -> Hashed secret guest token.
    // ==========================================================

    let cart: {
      id: string;
      expiresAt: Date | null;
    } | null = null;

    if (customerId) {

      // SECTION 6.4.1: AUTHENTICATED CUSTOMER CART

      cart = await prisma.cart.findUnique({
        where: {
          userId: customerId,
        },
        select: {
          id: true,
          expiresAt: true,
        },
      });

    } else {

      // SECTION 6.4.2: IDENTIFY GUEST CART

      const token: unknown = req.cookies?.lc_guest_cart;

      if (
        typeof token !== "string" ||
        !/^[a-f0-9]{64}$/.test(token)
      ) {
        res.status(401).json({
          error: "Guest cart not found",
        });
        return;
      }

      // PostgreSQL stores the hash, never the raw secret.
      const tokenHash = createHash("sha256")
        .update(token)
        .digest("hex");

      cart = await prisma.cart.findUnique({
        where: {
          guestTokenHash: tokenHash,
        },
        select: {
          id: true,
          expiresAt: true,
        },
      });
    }

    // ==========================================================
    // SECTION 6.4.3: VALIDATE THE CART
    //
    // Guest carts must have a future expiration date.
    // Customer carts do not require guest expiration.
    // ==========================================================

    if (
      !cart ||
      (
        !customerId &&
        (cart.expiresAt === null || cart.expiresAt <= new Date())
      )
    ) {
      res.status(customerId ? 404 : 401).json({
        error: "Shopping cart not found or expired",
      });
      return;
    }

    // ==========================================================
    // SECTION 6.5 CONTINUES BELOW
    //
    // The existing deleteMany operation must still check:
    // id: itemId AND cartId: cart.id
    // ==========================================================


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
  }
  catch (error) {
    console.error("Cart item removal failed:", error);
    res.status(500).json({
      error: "Unable to remove cart item",
    });
  }
});


// ============================================================
// SECTION 7: MERGE GUEST CART INTO CUSTOMER CART
//
// METHOD: POST
// URL: /api/cart/merge
//
// PURPOSE:
// Transfer an anonymous guest's shopping bag into their
// authenticated customer account.
//
// SECURITY:
// - Verify the request origin.
// - Resolve the customer from a real login session.
// - Read the guest token from its HttpOnly cookie.
// - Never trust customer IDs or cart IDs from React.
// - Preserve guest items when merging fails.
// ============================================================

router.post("/merge", async (req, res) => {

  // ==========================================================
  // SECTION 7.1: PREVENT RESPONSE CACHING
  // ==========================================================

  res.set("Cache-Control", "no-store");

  // ==========================================================
  // SECTION 7.2: CHECK REQUEST ORIGIN
  //
  // This operation modifies database records.
  // Only requests from our configured storefront are allowed.
  // ==========================================================

  const allowedOrigin =
    process.env.STOREFRONT_ORIGIN ??
    (process.env.NODE_ENV === "production"
      ? undefined
      : "http://localhost:5173");

  if (!allowedOrigin || req.get("origin") !== allowedOrigin) {
    res.status(403).json({
      error: "Origin not allowed",
    });
    return;
  }

  try {

    // ========================================================
    // SECTION 7.3: REQUIRE AN AUTHENTICATED CUSTOMER
    //
    // Resolve the customer ID from the existing session.
    // ========================================================

    const customerId = await resolveCustomerId(req);

    if (!customerId) {
      res.status(401).json({
        error: "Authentication required",
      });
      return;
    }

    // ========================================================
    // SECTION 7.4: READ THE GUEST CART COOKIE
    //
    // The browser sends this HttpOnly cookie automatically
    // for requests to /api/cart.
    // ========================================================

    const guestToken: unknown = req.cookies?.lc_guest_cart;

    // Without a valid guest token, there is nothing to merge.
    if (
      typeof guestToken !== "string" ||
      !/^[a-f0-9]{64}$/.test(guestToken)
    ) {
      res.status(200).json({
        merged: false,
        mergedVariants: 0,
      });
      return;
    }

    // ========================================================
    // SECTION 7.5: EXECUTE THE DATABASE TRANSACTION
    //
    // The service handles:
    // - Existing customer cart lookup or creation.
    // - Matching product variants.
    // - Quantity and inventory validation.
    // - Atomic transfer and guest-cart deletion.
    // ========================================================

    const result = await mergeGuestCartForCustomer(
      customerId,
      guestToken,
    );

    // ========================================================
    // SECTION 7.6: CLEAR CONSUMED GUEST COOKIE
    //
    // Clear only after a successful transaction.
    // The cookie path must match its original path.
    // ========================================================

    if (result.merged) {
      res.clearCookie("lc_guest_cart", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/api/cart",
      });
    }

    // ========================================================
    // SECTION 7.7: RETURN THE MERGE RESULT
    // ========================================================

    res.status(200).json(result);

  } catch (error) {

    // ========================================================
    // SECTION 7.8: HANDLE QUANTITY OR STOCK CONFLICTS
    //
    // A conflict causes the transaction to roll back.
    // The guest cart remains available for later resolution.
    // ========================================================

    if (error instanceof CartMergeConflictError) {
      res.status(409).json({
        error: "Cart quantities exceed stock or item limits",
      });
      return;
    }

    // ========================================================
    // SECTION 7.9: HANDLE UNEXPECTED ERRORS
    //
    // Never expose internal Prisma errors to customers.
    // ========================================================

    console.error("Guest cart merge failed:", error);

    res.status(500).json({
      error: "Unable to merge shopping carts",
    });
  }
});


// SECTION 7: EXPORT ROUTER
export default router;
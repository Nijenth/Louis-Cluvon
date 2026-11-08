/**
 * FILE: src/routes/cart.ts
 * PURPOSE: HTTP layer for the shopping bag.
 *
 *   GET    /api/cart               the shopper's bag
 *   POST   /api/cart/items         add a variant   { sku, quantity }
 *   PATCH  /api/cart/items/:itemId set a quantity  { quantity }
 *   DELETE /api/cart/items/:itemId remove a line
 *   POST   /api/cart/merge         move the guest bag into the account
 *
 * This file only checks the request, works out who the shopper is and
 * sends the answer. The bag rules live in src/cart/cartService.ts.
 *
 * SECURITY:
 * - The shopper comes from the verified login session or the guest
 *   cookie, never from IDs in the request.
 * - Changes require the storefront origin (requireStorefrontOrigin).
 * - Unexpected errors go to the central error handler (app.ts).
 */

import { Router, type Request, type Response } from "express";

import { resolveCustomerId } from "../auth/customerSession.js";
import { addItem, getCartItems, removeItem, setItemQuantity, type CartResult, type Shopper } from "../cart/cartService.js";
import {
  GUEST_CART_COOKIE,
  GUEST_CART_LIFETIME_MS,
  guestCookieOptions,
  hashGuestToken,
  readGuestToken,
} from "../cart/guestCartToken.js";
import { CartMergeConflictError, mergeGuestCartForCustomer } from "../cart/mergeGuestCart.js";
import { requireStorefrontOrigin } from "../http/requireStorefrontOrigin.js";

const router = Router();

// A signed-in customer always uses their account bag; the guest
// cookie only counts when nobody is signed in.
async function identifyShopper(req: Request): Promise<Shopper> {
  const customerId = await resolveCustomerId(req);
  if (customerId) {
    return { kind: "customer", customerId };
  }
  const token = readGuestToken(req);
  return { kind: "guest", tokenHash: token ? hashGuestToken(token) : null };
}

function send(res: Response, result: CartResult): void {
  if (result.newGuestToken) {
    // HttpOnly: page scripts can never read the bag's secret.
    res.cookie(GUEST_CART_COOKIE, result.newGuestToken, {
      ...guestCookieOptions(),
      maxAge: GUEST_CART_LIFETIME_MS,
    });
  }
  res.status(result.status).json(result.body);
}

// The request body must be a JSON object.
function readJsonObject(req: Request, res: Response): Record<string, unknown> | null {
  if (!req.is("application/json")) {
    res.status(415).json({ error: "JSON request required" });
    return null;
  }
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    res.status(400).json({ error: "Invalid request body" });
    return null;
  }
  return body as Record<string, unknown>;
}

// One bag line holds 1 to 10 units; removing uses DELETE, not 0.
function isLineQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 10;
}

function readItemId(req: Request, res: Response): string | null {
  const itemId = req.params.itemId;
  if (typeof itemId !== "string" || !itemId) {
    res.status(400).json({ error: "Invalid cart item ID" });
    return null;
  }
  return itemId;
}

router.get("/", async (req, res) => {
  send(res, await getCartItems(await identifyShopper(req)));
});

router.post("/items", requireStorefrontOrigin, async (req, res) => {
  const body = readJsonObject(req, res);
  if (!body) return;

  const { sku, quantity } = body;
  if (typeof sku !== "string" || sku.length === 0 || sku.length > 128) {
    res.status(400).json({ error: "Invalid SKU" });
    return;
  }
  if (!isLineQuantity(quantity)) {
    res.status(400).json({ error: "Quantity must be an integer between 1 and 10" });
    return;
  }

  send(res, await addItem(await identifyShopper(req), sku, quantity));
});

router.patch("/items/:itemId", requireStorefrontOrigin, async (req, res) => {
  const body = readJsonObject(req, res);
  if (!body) return;
  const itemId = readItemId(req, res);
  if (!itemId) return;

  const { quantity } = body;
  if (!isLineQuantity(quantity)) {
    res.status(400).json({ error: "Quantity must be an integer between 1 and 10" });
    return;
  }

  send(res, await setItemQuantity(await identifyShopper(req), itemId, quantity));
});

router.delete("/items/:itemId", requireStorefrontOrigin, async (req, res) => {
  const itemId = readItemId(req, res);
  if (!itemId) return;

  send(res, await removeItem(await identifyShopper(req), itemId));
});

router.post("/merge", requireStorefrontOrigin, async (req, res) => {
  res.set("Cache-Control", "no-store");

  const customerId = await resolveCustomerId(req);
  if (!customerId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const guestToken = readGuestToken(req);
  if (!guestToken) {
    res.status(200).json({ merged: false, mergedVariants: 0 });
    return;
  }

  try {
    // One transaction: moves every line, checks limits and stock,
    // deletes the guest bag. Any conflict rolls it all back.
    const result = await mergeGuestCartForCustomer(customerId, guestToken);
    if (result.merged) {
      // Same options as when it was set, or the browser keeps it.
      res.clearCookie(GUEST_CART_COOKIE, guestCookieOptions());
    }
    res.status(200).json(result);
  } catch (error) {
    if (error instanceof CartMergeConflictError) {
      // The guest bag is untouched, so the shopper can fix it later.
      res.status(409).json({ error: "Cart quantities exceed stock or item limits" });
      return;
    }
    throw error;
  }
});

export default router;

/**
 * FILE: src/cart/cartService.ts
 * PURPOSE: Everything the shopping bag does, for both kinds of shopper.
 *
 * SHOPPERS:
 * - Signed-in customers have one permanent bag (Cart.userId). Every
 *   change runs inside withCustomerCartLock, which locks the customer's
 *   User row, so a bag change can't race checkout or a guest-bag merge.
 * - Guests have a bag found by the hash of their cookie token
 *   (Cart.guestTokenHash) that expires after 7 days.
 *
 * Each action is written once against a database client (`db`): the
 * locked transaction for customers, the plain client for guests.
 *
 * RULES:
 * - Prices and stock always come from PostgreSQL, never the browser.
 * - A bag line holds 1 to 10 units, and never more than are available
 *   (onHand - reserved). Adding to the bag does not reserve stock;
 *   checkout does.
 * - Item IDs are only ever used together with the shopper's own cart
 *   ID, so knowing another shopper's item ID gets you nothing.
 *
 * Results are { status, body } for the route to send as they are.
 */

import { prisma } from "../db/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";
import { withCustomerCartLock } from "./withCustomerCartLock.js";
import { GUEST_CART_LIFETIME_MS, newGuestToken } from "./guestCartToken.js";

type Db = Prisma.TransactionClient;

export type Shopper =
  | { kind: "customer"; customerId: string }
  // tokenHash is null when the request had no valid guest cookie.
  | { kind: "guest"; tokenHash: string | null };

export type CartResult = {
  status: number;
  body: Record<string, unknown>;
  // Set when a new guest bag was created: the route sends it as a cookie.
  newGuestToken?: string;
};

const MAX_LINE_QUANTITY = 10;

function availableUnits(inventory: { onHand: number; reserved: number } | null): number {
  return Math.max(0, (inventory?.onHand ?? 0) - (inventory?.reserved ?? 0));
}

const VARIANT_STOCK_SELECT = {
  id: true,
  sku: true,
  product: { select: { isPublished: true } },
  inventory: { select: { onHand: true, reserved: true } },
} as const;

// ------------------------------------------------------------
// Finding the shopper's bag
// ------------------------------------------------------------

// The guest's bag, only while it hasn't expired.
async function findActiveGuestCart(tokenHash: string): Promise<{ id: string } | null> {
  const cart = await prisma.cart.findUnique({
    where: { guestTokenHash: tokenHash },
    select: { id: true, expiresAt: true },
  });
  return cart && cart.expiresAt !== null && cart.expiresAt > new Date() ? { id: cart.id } : null;
}

// Runs `action` on the shopper's existing bag, or answers that there
// isn't one: guests get 401 (their cookie is missing, wrong or expired),
// customers 404.
async function withExistingCart(
  shopper: Shopper,
  action: (db: Db, cartId: string) => Promise<CartResult>,
): Promise<CartResult> {
  if (shopper.kind === "customer") {
    return withCustomerCartLock(shopper.customerId, async (tx) => {
      const cart = await tx.cart.findUnique({
        where: { userId: shopper.customerId },
        select: { id: true },
      });
      if (!cart) {
        return { status: 404, body: { error: "Shopping cart not found or expired" } };
      }
      return action(tx, cart.id);
    });
  }

  if (!shopper.tokenHash) {
    return { status: 401, body: { error: "Guest cart not found" } };
  }
  const cart = await findActiveGuestCart(shopper.tokenHash);
  if (!cart) {
    return { status: 401, body: { error: "Shopping cart not found or expired" } };
  }
  return action(prisma, cart.id);
}

// ------------------------------------------------------------
// GET /api/cart
// ------------------------------------------------------------

export async function getCartItems(shopper: Shopper): Promise<CartResult> {
  const where =
    shopper.kind === "customer"
      ? { userId: shopper.customerId }
      : shopper.tokenHash
        ? { guestTokenHash: shopper.tokenHash }
        : null;
  // A visitor without a bag gets an empty one; nothing is created.
  if (!where) {
    return { status: 200, body: { items: [] } };
  }

  const cart = await prisma.cart.findUnique({
    where,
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
              product: { select: { name: true, slug: true, isPublished: true } },
              inventory: { select: { onHand: true, reserved: true } },
            },
          },
        },
      },
    },
  });

  // Only guest bags expire.
  if (
    !cart ||
    (shopper.kind === "guest" && (cart.expiresAt === null || cart.expiresAt <= new Date()))
  ) {
    return { status: 200, body: { items: [] } };
  }

  // Exact stock stays private: only an availability label is shown.
  const items = cart.items.map((item) => {
    const { variant } = item;
    const available = availableUnits(variant.inventory);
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
      unitPrice: { amount: variant.priceAmount, currency: variant.currency },
      lineTotal: { amount: variant.priceAmount * item.quantity, currency: variant.currency },
      availability,
    };
  });

  return { status: 200, body: { items } };
}

// ------------------------------------------------------------
// POST /api/cart/items
// ------------------------------------------------------------

// Adds `quantity` units to an existing bag's line for this variant.
async function addToExistingCart(
  db: Db,
  cartId: string,
  variant: { id: string; sku: string },
  quantity: number,
  available: number,
): Promise<CartResult> {
  const existing = await db.cartItem.findUnique({
    where: { cartId_variantId: { cartId, variantId: variant.id } },
    select: { quantity: true },
  });
  const newQuantity = (existing?.quantity ?? 0) + quantity;
  if (newQuantity > MAX_LINE_QUANTITY || newQuantity > available) {
    return {
      status: 409,
      body: { error: "Requested quantity exceeds available stock or cart limit" },
    };
  }

  const saved = await db.cartItem.upsert({
    where: { cartId_variantId: { cartId, variantId: variant.id } },
    create: { cartId, variantId: variant.id, quantity },
    update: { quantity: { increment: quantity } },
    select: { quantity: true },
  });
  return { status: 200, body: { message: "Added to bag", sku: variant.sku, quantity: saved.quantity } };
}

// Looks the variant up and checks it can be bought in this quantity.
async function checkVariant(
  db: Db,
  sku: string,
  quantity: number,
): Promise<{ ok: true; variant: { id: string; sku: string }; available: number } | { ok: false; result: CartResult }> {
  const variant = await db.productVariant.findUnique({ where: { sku }, select: VARIANT_STOCK_SELECT });
  // Unpublished products can't be bought.
  if (!variant || !variant.product.isPublished) {
    return { ok: false, result: { status: 404, body: { error: "Product variant not found" } } };
  }
  const available = availableUnits(variant.inventory);
  if (available < quantity) {
    return { ok: false, result: { status: 409, body: { error: "Insufficient stock" } } };
  }
  return { ok: true, variant: { id: variant.id, sku: variant.sku }, available };
}

export async function addItem(shopper: Shopper, sku: string, quantity: number): Promise<CartResult> {
  // A quick check outside any lock, so obviously impossible requests
  // never wait for the customer's lock.
  const first = await checkVariant(prisma, sku, quantity);
  if (!first.ok) {
    return first.result;
  }

  if (shopper.kind === "customer") {
    return withCustomerCartLock(shopper.customerId, async (tx) => {
      // Stock may have changed while waiting for the lock: check again.
      const fresh = await checkVariant(tx, sku, quantity);
      if (!fresh.ok) {
        return fresh.result;
      }

      const cart = await tx.cart.findUnique({
        where: { userId: shopper.customerId },
        select: { id: true },
      });
      if (!cart) {
        await tx.cart.create({
          data: {
            userId: shopper.customerId,
            items: { create: { variantId: fresh.variant.id, quantity } },
          },
        });
        return { status: 201, body: { message: "Added to bag", sku, quantity } };
      }
      return addToExistingCart(tx, cart.id, fresh.variant, quantity, fresh.available);
    });
  }

  const cart = shopper.tokenHash ? await findActiveGuestCart(shopper.tokenHash) : null;
  if (!cart) {
    // No bag yet (or it expired): create one with a fresh secret token.
    const guest = newGuestToken();
    await prisma.cart.create({
      data: {
        guestTokenHash: guest.hash,
        expiresAt: new Date(Date.now() + GUEST_CART_LIFETIME_MS),
        items: { create: { variantId: first.variant.id, quantity } },
      },
    });
    return {
      status: 201,
      body: { message: "Added to bag", sku, quantity },
      newGuestToken: guest.token,
    };
  }
  return addToExistingCart(prisma, cart.id, first.variant, quantity, first.available);
}

// ------------------------------------------------------------
// PATCH /api/cart/items/:itemId
// ------------------------------------------------------------

export function setItemQuantity(shopper: Shopper, itemId: string, quantity: number): Promise<CartResult> {
  return withExistingCart(shopper, async (db, cartId) => {
    const item = await db.cartItem.findFirst({
      where: { id: itemId, cartId },
      select: { variant: { select: VARIANT_STOCK_SELECT } },
    });
    if (!item) {
      return { status: 404, body: { error: "Cart item not found" } };
    }
    if (!item.variant.product.isPublished) {
      return { status: 409, body: { error: "Product is no longer available" } };
    }
    if (quantity > availableUnits(item.variant.inventory)) {
      return { status: 409, body: { error: "Requested quantity exceeds available stock" } };
    }

    // cartId stays in the write condition as a second ownership check.
    const updated = await db.cartItem.updateMany({ where: { id: itemId, cartId }, data: { quantity } });
    if (updated.count !== 1) {
      return { status: 404, body: { error: "Cart item not found" } };
    }
    return { status: 200, body: { message: "Cart quantity updated", sku: item.variant.sku, quantity } };
  });
}

// ------------------------------------------------------------
// DELETE /api/cart/items/:itemId
// ------------------------------------------------------------

export function removeItem(shopper: Shopper, itemId: string): Promise<CartResult> {
  return withExistingCart(shopper, async (db, cartId) => {
    // Both IDs must match: one shopper can't delete another's items.
    const deleted = await db.cartItem.deleteMany({ where: { id: itemId, cartId } });
    if (deleted.count !== 1) {
      return { status: 404, body: { error: "Cart item not found" } };
    }
    return { status: 200, body: { message: "Item removed from bag" } };
  });
}

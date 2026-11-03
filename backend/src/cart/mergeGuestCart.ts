
/**
 * ============================================================
 * FILE: backend/src/cart/mergeGuestCart.ts
 *
 * PURPOSE:
 * Transfer an anonymous guest cart into a registered
 * customer's persistent shopping cart.
 *
 * SAFETY:
 * - Combine matching variants without creating duplicates.
 * - Respect stock and per-variant quantity limits.
 * - Perform all changes in one database transaction.
 * - Preserve guest items if the transaction fails.
 * - Prevent repeated merging of the same guest cart.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { createHash } from "node:crypto";
import { prisma } from "../db/prisma.js";

// ============================================================
// SECTION 2: MERGE RESULT AND CONFLICT ERROR
// ============================================================

export type CartMergeResult = {
    merged: boolean;
    mergedVariants: number;
};

export class CartMergeConflictError extends Error {
    constructor() {
        super("Cart quantities exceed stock or item limits.");
        this.name = "CartMergeConflictError";
    }
}

// ============================================================
// SECTION 3: MERGE GUEST CART INTO CUSTOMER CART
//
// customerId must come from a verified login session.
// rawGuestToken must come from the protected guest cookie.
// ============================================================

export async function mergeGuestCartForCustomer(
    customerId: string,
    rawGuestToken: string,
): Promise<CartMergeResult> {

    // SECTION 3.1: VALIDATE THE GUEST TOKEN FORMAT

    if (!/^[a-f0-9]{64}$/.test(rawGuestToken)) {
        return { merged: false, mergedVariants: 0 };
    }

    // SECTION 3.2: HASH THE GUEST TOKEN

    const guestTokenHash = createHash("sha256")
        .update(rawGuestToken)
        .digest("hex");

    // ==========================================================
    // SECTION 4: START ATOMIC DATABASE TRANSACTION
    //
    // Either all items transfer or none transfer.
    // ==========================================================

    return prisma.$transaction(async (tx) => {

        // SECTION 4.1: LOCK THE GUEST CART
        //
        // This PostgreSQL row lock prevents simultaneous merge
        // requests from consuming the same guest cart twice.

        const guestCarts = await tx.$queryRaw<
            Array<{ id: string; expiresAt: Date | null }>
        >`
      SELECT "id", "expiresAt"
      FROM "Cart"
      WHERE "guestTokenHash" = ${guestTokenHash}
      FOR UPDATE
    `;

        const guestCart = guestCarts[0];

        // SECTION 4.2: IGNORE MISSING OR EXPIRED GUEST CARTS

        if (
            !guestCart ||
            guestCart.expiresAt === null ||
            guestCart.expiresAt <= new Date()
        ) {
            return { merged: false, mergedVariants: 0 };
        }

        // SECTION 4.3: RETRIEVE GUEST CART ITEMS

        const guestItems = await tx.cartItem.findMany({
            where: {
                cartId: guestCart.id,
            },

            select: {
                variantId: true,
                quantity: true,

                variant: {
                    select: {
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

        // ========================================================
        // SECTION 4.4: LOCK THE CUSTOMER RECORD
        //
        // Serialize simultaneous merge operations targeting
        // the same registered customer.
        // ========================================================

        await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "User"
      WHERE "id" = ${customerId}
      FOR UPDATE
    `;

        // ========================================================
        // SECTION 4.5: FIND OR CREATE THE CUSTOMER CART
        //
        // userId is unique in our Cart model.
        // ========================================================

        const customerCart = await tx.cart.upsert({
            where: {
                userId: customerId,
            },

            create: {
                userId: customerId,
            },

            update: {},

            select: {
                id: true,
            },
        });

        // ========================================================
        // SECTION 4.6: MERGE EACH GUEST ITEM
        // ========================================================

        for (const guestItem of guestItems) {

            // Find any matching variant in the customer cart.
            const existingItem = await tx.cartItem.findUnique({
                where: {
                    cartId_variantId: {
                        cartId: customerCart.id,
                        variantId: guestItem.variantId,
                    },
                },

                select: {
                    quantity: true,
                },
            });

            // Combine quantities for identical variants.
            const mergedQuantity =
                (existingItem?.quantity ?? 0) + guestItem.quantity;

            // Calculate available inventory.
            const available = Math.max(
                0,
                (guestItem.variant.inventory?.onHand ?? 0) -
                (guestItem.variant.inventory?.reserved ?? 0),
            );

            // ======================================================
            // SECTION 4.7: ENFORCE MERGE LIMITS
            //
            // Throwing an error rolls back the entire transaction.
            // Do not silently discard guest items.
            // ======================================================

            if (
                !guestItem.variant.product.isPublished ||
                mergedQuantity < 1 ||
                mergedQuantity > 10 ||
                mergedQuantity > available
            ) {
                throw new CartMergeConflictError();
            }

            // ======================================================
            // SECTION 4.8: SAVE COMBINED QUANTITY
            // ======================================================

            await tx.cartItem.upsert({
                where: {
                    cartId_variantId: {
                        cartId: customerCart.id,
                        variantId: guestItem.variantId,
                    },
                },

                create: {
                    cartId: customerCart.id,
                    variantId: guestItem.variantId,
                    quantity: mergedQuantity,
                },

                update: {
                    quantity: mergedQuantity,
                },
            });
        }

        // ========================================================
        // SECTION 4.9: DELETE THE CONSUMED GUEST CART
        //
        // Only happens after all items successfully transfer.
        //
        // The related guest CartItem rows are removed by the
        // existing database cascade relationship.
        //
        // A repeated merge cannot transfer these items again.
        // ========================================================

        await tx.cart.delete({
            where: {
                id: guestCart.id,
            },
        });

        // SECTION 4.10: REPORT SUCCESS

        return {
            merged: true,
            mergedVariants: guestItems.length,
        };

    });
}
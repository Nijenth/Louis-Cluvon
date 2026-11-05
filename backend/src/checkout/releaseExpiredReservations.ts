
/**
 * ============================================================
 * LOUIS CLUVON — EXPIRED RESERVATION CLEANUP
 * File: backend/src/checkout/releaseExpiredReservations.ts
 *
 * PURPOSE:
 * Cancel expired unpaid orders and release their inventory.
 *
 * SAFETY:
 * - Only PENDING_PAYMENT orders can expire here.
 * - Each order is processed in a database transaction.
 * - Inventory and order status change atomically.
 * - Concurrent cleanup workers cannot claim the same order.
 *
 * IMPORTANT:
 * This file defines a service. It does not run automatically.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { prisma } from "../db/prisma.js";

// ============================================================
// SECTION 2: CLEANUP LIMIT
//
// PURPOSE:
// Limit the number of orders processed in one invocation.
// Another invocation can handle remaining expired orders.
// ============================================================

const MAX_ORDERS_PER_RUN = 20;

// ============================================================
// SECTION 3: RELEASE EXPIRED INVENTORY RESERVATIONS
//
// RETURNS:
// Number of expired orders successfully cancelled.
//
// IMPORTANT:
// A scheduler will call this function in a later step.
// ============================================================

export async function releaseExpiredReservations(): Promise<number> {

    let cancelledCount = 0;

    // ----------------------------------------------------------
    // SECTION 3.1: PROCESS ORDERS ONE AT A TIME
    // ----------------------------------------------------------

    for (let index = 0; index < MAX_ORDERS_PER_RUN; index++) {

        // --------------------------------------------------------
        // SECTION 3.2: BEGIN ATOMIC DATABASE TRANSACTION
        // --------------------------------------------------------

        const cancelled = await prisma.$transaction(
            async (tx) => {

                // ----------------------------------------------------
                // SECTION 3.3: CLAIM ONE EXPIRED UNPAID ORDER
                //
                // FOR UPDATE locks the selected order row.
                //
                // SKIP LOCKED allows another cleanup worker to skip
                // orders already being processed.
                //
                // We never cancel confirmed or delivered orders.
                // ----------------------------------------------------

                const expiredOrders = await tx.$queryRaw<
                    Array<{ id: string }>
                >`
          SELECT "id"
          FROM "Order"
          WHERE "status" = 'PENDING_PAYMENT'
            AND "reservationExpiresAt" IS NOT NULL
            -- Compare UTC timestamps without timezone conversion.
AND "reservationExpiresAt" <= (NOW() AT TIME ZONE 'UTC')
          ORDER BY "reservationExpiresAt", "id"
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        `;

                const expiredOrder = expiredOrders[0];

                // ----------------------------------------------------
                // SECTION 3.4: NOTHING LEFT TO PROCESS
                // ----------------------------------------------------

                if (!expiredOrder) {
                    return false;
                }

                // ----------------------------------------------------
                // SECTION 3.5: LOAD ORDER ITEMS
                //
                // Each item records the quantity reserved at checkout.
                // ----------------------------------------------------

                const items = await tx.orderItem.findMany({
                    where: {
                        orderId: expiredOrder.id,
                    },

                    select: {
                        variantId: true,
                        quantity: true,
                    },
                });

                if (items.length === 0) {
                    throw new Error(
                        "Expired pending order has no order items",
                    );
                }

                // ----------------------------------------------------
                // SECTION 3.6: AGGREGATE RESERVED QUANTITIES
                //
                // A Map groups quantities by product variant.
                // This avoids releasing the same variant separately
                // when an order contains multiple matching lines.
                //
                // A null variantId means the variant was deleted.
                // In that case its inventory record cannot remain
                // reserved through this relationship.
                // ----------------------------------------------------

                const quantities = new Map<string, number>();

                for (const item of items) {

                    if (
                        !Number.isInteger(item.quantity) ||
                        item.quantity < 1
                    ) {
                        throw new Error("Invalid stored order quantity");
                    }

                    if (item.variantId === null) {
                        continue;
                    }

                    const existing = quantities.get(item.variantId) ?? 0;
                    const combined = existing + item.quantity;

                    if (combined > 2_147_483_647) {
                        throw new Error("Reservation quantity overflow");
                    }

                    quantities.set(item.variantId, combined);
                }

                // ----------------------------------------------------
                // SECTION 3.7: RELEASE INVENTORY RESERVATIONS
                //
                // SECURITY:
                // Only decrement reserved when enough reserved stock
                // exists. Never allow reserved to become negative.
                //
                // ATOMICITY:
                // If any inventory release fails, the transaction
                // rolls back and the order remains unchanged.
                // ----------------------------------------------------

                for (const [variantId, quantity] of quantities) {

                    const released = await tx.$queryRaw<
                        Array<{ variantId: string }>
                    >`
            UPDATE "Inventory"
            SET
              "reserved" = "reserved" - ${quantity}::integer,
              "updatedAt" = NOW()
            WHERE "variantId" = ${variantId}
              AND "reserved" >= ${quantity}::integer
            RETURNING "variantId"
          `;

                    if (released.length !== 1) {
                        throw new Error(
                            "Unable to release inventory reservation",
                        );
                    }
                }

                // ----------------------------------------------------
                // SECTION 3.8: CANCEL THE EXPIRED ORDER
                //
                // This status update commits together with the
                // inventory releases.
                // ----------------------------------------------------

                const updatedOrder = await tx.order.updateMany({
                    where: {
                        id: expiredOrder.id,
                        status: "PENDING_PAYMENT",
                    },

                    data: {
                        status: "CANCELLED",
                    },
                });

                if (updatedOrder.count !== 1) {
                    throw new Error("Expired order state changed");
                }

                // ----------------------------------------------------
                // SECTION 3.9: COMPLETE THIS ORDER TRANSACTION
                // ----------------------------------------------------

                return true;
            },

            {
                maxWait: 10_000,
                timeout: 20_000,
            },
        );

        // --------------------------------------------------------
        // SECTION 3.10: STOP WHEN NO EXPIRED ORDER IS AVAILABLE
        // --------------------------------------------------------

        if (!cancelled) {
            break;
        }

        cancelledCount++;
    }

    // ----------------------------------------------------------
    // SECTION 3.11: RETURN NUMBER OF CANCELLED ORDERS
    // ----------------------------------------------------------

    return cancelledCount;
}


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
 * - An order with a Stripe session is released only once Stripe
 *   says that session can no longer be paid. A completed or still
 *   open session is left for the webhook, and its reservation is
 *   extended, so a customer is never charged for released stock.
 * - Each order is processed in its own transaction; inventory and
 *   order status change atomically.
 * - Concurrent cleanup workers cannot claim the same order.
 * - A failing order is logged and skipped for the rest of the run,
 *   so one bad record cannot block every other release.
 *
 * LOCKING: Order (FOR UPDATE SKIP LOCKED), then Inventory rows in
 * variantId order (src/inventory/lockOrder.ts). The Stripe check
 * runs before the transaction, with no locks held.
 *
 * Callers: the development scheduler and src/jobs/releaseReservations.ts.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { prisma } from "../db/prisma.js";
import { compareVariantIds } from "../inventory/lockOrder.js";
import { getPaymentGatewayIfConfigured } from "../payments/paymentGateway.js";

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
// ============================================================

// How long to wait again for a payment Stripe reports as completed
// or still in progress before checking that order again.
const PAYMENT_GRACE_MINUTES = 30;

export type ReleaseResult = {
    cancelled: number;
    // Payment completed or still possible: left for the webhook.
    deferred: number;
    // Errors; logged and need a person to look at them.
    failed: number;
};

// Returns the number of orders cancelled.
export async function releaseExpiredReservations(): Promise<number> {
    return (await releaseExpiredReservationsDetailed()).cancelled;
}

// `seen` lists orders already handled or skipped; pass the same
// array across batches so a failing order is tried once per run.
export async function releaseExpiredReservationsDetailed(
    seen: string[] = [],
): Promise<ReleaseResult> {
    const result: ReleaseResult = { cancelled: 0, deferred: 0, failed: 0 };

    for (let index = 0; index < MAX_ORDERS_PER_RUN; index++) {
        // --------------------------------------------------------
        // SECTION 3.1: FIND THE NEXT EXPIRED ORDER (NO LOCK YET)
        // --------------------------------------------------------
        const candidates = await prisma.$queryRaw<
            Array<{ id: string; stripeCheckoutSessionId: string | null }>
        >`
          SELECT "id", "stripeCheckoutSessionId"
          FROM "Order"
          WHERE "status" = 'PENDING_PAYMENT'
            AND "reservationExpiresAt" IS NOT NULL
            -- Zone-less column storing UTC: compare in UTC.
            AND "reservationExpiresAt" <= (NOW() AT TIME ZONE 'UTC')
            AND NOT ("id" = ANY(${seen}::text[]))
          ORDER BY "reservationExpiresAt", "id"
          LIMIT 1
        `;

        const candidate = candidates[0];
        if (!candidate) {
            break;
        }
        seen.push(candidate.id);

        // --------------------------------------------------------
        // SECTION 3.2: ASK STRIPE BEFORE RELEASING A PAYABLE ORDER
        //
        // Outside any transaction: no locks are held during the
        // network call. The release below re-checks the order.
        // --------------------------------------------------------
        const gateway = getPaymentGatewayIfConfigured();

        if (candidate.stripeCheckoutSessionId && gateway) {
            let sessionStatus: "open" | "complete" | "expired";
            try {
                sessionStatus = (
                    await gateway.retrieveCheckoutSession(candidate.stripeCheckoutSessionId)
                ).status;
            } catch (error) {
                result.failed++;
                console.error(
                    `Reservation release: could not check Stripe for order ${candidate.id}:`,
                    error instanceof Error ? error.message : error,
                );
                continue;
            }

            if (sessionStatus !== "expired") {
                await prisma.$executeRaw`
                  UPDATE "Order"
                  SET "reservationExpiresAt" =
                        (NOW() AT TIME ZONE 'UTC') + make_interval(mins => ${PAYMENT_GRACE_MINUTES}::integer),
                      "updatedAt" = (NOW() AT TIME ZONE 'UTC')
                  WHERE "id" = ${candidate.id}
                    AND "status" = 'PENDING_PAYMENT'
                `;
                result.deferred++;
                console.warn(
                    `Reservation release: order ${candidate.id}'s Stripe session is ${sessionStatus}; ` +
                        "kept reserved for the payment webhook.",
                );
                continue;
            }
        }

        // --------------------------------------------------------
        // SECTION 3.3: RELEASE ONE ORDER ATOMICALLY
        // --------------------------------------------------------
        try {
            const cancelled = await releaseOrder(
                candidate.id,
                candidate.stripeCheckoutSessionId,
            );
            if (cancelled) {
                result.cancelled++;
            }
        } catch (error) {
            result.failed++;
            console.error(
                `Reservation release failed for order ${candidate.id}; needs review:`,
                error instanceof Error ? error.message : error,
            );
        }
    }

    return result;
}

// Returns false if the order changed since it was found (paid,
// claimed by another worker, re-extended or given a new session).
async function releaseOrder(
    orderId: string,
    expectedSessionId: string | null,
): Promise<boolean> {
    return prisma.$transaction(
        async (tx) => {
            // SKIP LOCKED: another worker or a payment in progress
            // holds this order; leave it to them.
            const locked = await tx.$queryRaw<Array<{ id: string }>>`
              SELECT "id"
              FROM "Order"
              WHERE "id" = ${orderId}
                AND "status" = 'PENDING_PAYMENT'
                AND "reservationExpiresAt" <= (NOW() AT TIME ZONE 'UTC')
                AND "stripeCheckoutSessionId" IS NOT DISTINCT FROM ${expectedSessionId}
              FOR UPDATE SKIP LOCKED
            `;

            if (locked.length === 0) {
                return false;
            }

            const items = await tx.orderItem.findMany({
                where: { orderId },
                select: { variantId: true, quantity: true },
            });

            if (items.length === 0) {
                throw new Error("Expired pending order has no order items");
            }

            // Group quantities by variant. A null variantId means the
            // variant was deleted, so there is nothing to release.
            const quantities = new Map<string, number>();
            for (const item of items) {
                if (!Number.isInteger(item.quantity) || item.quantity < 1) {
                    throw new Error("Invalid stored order quantity");
                }
                if (item.variantId === null) {
                    continue;
                }
                const combined = (quantities.get(item.variantId) ?? 0) + item.quantity;
                if (combined > 2_147_483_647) {
                    throw new Error("Reservation quantity overflow");
                }
                quantities.set(item.variantId, combined);
            }

            // Lock and update Inventory in the shared order.
            for (const variantId of [...quantities.keys()].sort(compareVariantIds)) {
                const quantity = quantities.get(variantId)!;
                const released = await tx.$queryRaw<Array<{ variantId: string }>>`
                  UPDATE "Inventory"
                  SET
                    "reserved" = "reserved" - ${quantity}::integer,
                    "updatedAt" = (NOW() AT TIME ZONE 'UTC')
                  WHERE "variantId" = ${variantId}
                    AND "reserved" >= ${quantity}::integer
                  RETURNING "variantId"
                `;

                if (released.length !== 1) {
                    throw new Error("Unable to release inventory reservation");
                }
            }

            await tx.order.update({
                where: { id: orderId },
                data: { status: "CANCELLED" },
            });

            return true;
        },
        {
            maxWait: 10_000,
            timeout: 20_000,
        },
    );
}

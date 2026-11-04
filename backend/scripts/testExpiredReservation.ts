
/**
 * ============================================================
 * LOUIS CLUVON — EXPIRED RESERVATION INTEGRATION TEST
 *
 * File: backend/scripts/testExpiredReservation.ts
 *
 * PURPOSE:
 * Verify that an expired unpaid order releases its reserved
 * inventory exactly once.
 *
 * SAFETY:
 * - Runs only against louis_cluvon_dev.
 * - Requires zero existing orders and reservations.
 * - Does not modify customer shopping carts.
 * - Deletes its temporary test order after a successful test.
 *
 * WARNING:
 * If a test fails after fixture creation, the test order
 * remains for inspection. Do not rerun blindly.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { randomBytes, randomUUID } from "node:crypto";

import { prisma } from "../src/db/prisma.js";

import type { Prisma } from "../src/generated/prisma/client.js";

import { releaseExpiredReservations } from
    "../src/checkout/releaseExpiredReservations.js";

// ============================================================
// SECTION 2: TEST CONFIGURATION
// ============================================================

const TEST_SKU = "LC01-M-SUI-007-CST-44";
const EXPECTED_DATABASE = "louis_cluvon_dev";

// ============================================================
// SECTION 3: RUN INTEGRATION TEST
// ============================================================

async function main() {

    // ----------------------------------------------------------
    // SECTION 3.1: VERIFY DATABASE IDENTITY
    //
    // Never run this integration test against production.
    // ----------------------------------------------------------

    if (process.env.NODE_ENV === "production") {
        throw new Error("Production testing is forbidden");
    }

    const database = await prisma.$queryRaw<
        Array<{ name: string }>
    >`
    SELECT current_database() AS name
  `;

    if (database[0]?.name !== EXPECTED_DATABASE) {
        throw new Error("Wrong database. Test aborted.");
    }

    // ----------------------------------------------------------
    // SECTION 3.2: VERIFY CLEAN STARTING STATE
    // ----------------------------------------------------------

    const ordersBefore = await prisma.order.count();

    const inventoryBefore = await prisma.inventory.aggregate({
        _sum: {
            reserved: true,
        },
    });

    if (
        ordersBefore !== 0 ||
        (inventoryBefore._sum.reserved ?? 0) !== 0
    ) {
        throw new Error(
            "Existing orders or reservations detected. Test aborted.",
        );
    }

    // ----------------------------------------------------------
    // SECTION 3.3: SELECT AN EXISTING TEST CUSTOMER
    //
    // We only need a valid customer foreign key.
    // We will not modify their cart or saved addresses.
    // ----------------------------------------------------------

    const customer = await prisma.user.findFirst({
        select: {
            id: true,
        },
    });

    if (!customer) {
        throw new Error("No test customer exists");
    }

    // ----------------------------------------------------------
    // SECTION 3.4: FIND A REAL PRODUCT VARIANT
    // ----------------------------------------------------------

    const variant = await prisma.productVariant.findUnique({
        where: {
            sku: TEST_SKU,
        },

        select: {
            id: true,
            sku: true,
            options: true,
            priceAmount: true,
            currency: true,

            product: {
                select: {
                    name: true,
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
        !variant ||
        !variant.product.isPublished ||
        !variant.inventory ||
        variant.inventory.onHand - variant.inventory.reserved < 1 ||
        !Number.isInteger(variant.priceAmount) ||
        variant.priceAmount < 0 ||
        variant.priceAmount > 2_147_483_647
    ) {
        throw new Error("Test product is unavailable or invalid");
    }

    const originalReserved = variant.inventory.reserved;

    // ==========================================================
    // SECTION 4: CREATE ONE TEMPORARY EXPIRED ORDER
    //
    // Inventory reservation and order creation happen inside
    // the same database transaction.
    // ==========================================================

    const fixtureOrderId = await prisma.$transaction(
        async (tx) => {

            // --------------------------------------------------------
            // SECTION 4.1: RESERVE ONE AVAILABLE INVENTORY UNIT
            // --------------------------------------------------------

            const reservation = await tx.$queryRaw<
                Array<{ variantId: string }>
            >`
        UPDATE "Inventory"
        SET
          "reserved" = "reserved" + 1,
          "updatedAt" = NOW()
        WHERE "variantId" = ${variant.id}
          AND "onHand" - "reserved" >= 1
        RETURNING "variantId"
      `;

            if (reservation.length !== 1) {
                throw new Error("Unable to reserve test inventory");
            }

            // --------------------------------------------------------
            // SECTION 4.2: CREATE AN EXPIRED PENDING ORDER
            //
            // The expiry timestamp is one minute in the past.
            // No real payment or shipping operation occurs.
            // --------------------------------------------------------

            const order = await tx.order.create({
                data: {
                    orderNumber:
                        `LC-TEST-${randomBytes(8).toString("hex").toUpperCase()}`,

                    userId: customer.id,
                    idempotencyKey: randomUUID(),

                    status: "PENDING_PAYMENT",
                    reservationExpiresAt: new Date(Date.now() - 60_000),

                    currency: variant.currency,
                    subtotalAmount: variant.priceAmount,
                    shippingAmount: 0,
                    taxAmount: 0,
                    totalAmount: variant.priceAmount,

                    // Test-only shipping snapshot.
                    shippingRecipientName: "Reservation Test",
                    shippingPhone: null,
                    shippingLine1: "No real shipment",
                    shippingLine2: null,
                    shippingCity: "Test City",
                    shippingRegion: null,
                    shippingPostalCode: "000000",
                    shippingCountryCode: "IN",

                    items: {
                        create: {
                            variantId: variant.id,
                            productName: variant.product.name,
                            sku: variant.sku,
                            selectedOptions:
                                variant.options as Prisma.InputJsonValue,
                            quantity: 1,
                            unitPriceAmount: variant.priceAmount,
                            lineTotalAmount: variant.priceAmount,
                        },
                    },
                },

                select: {
                    id: true,
                },
            });

            return order.id;
        },
    );

    console.log("Temporary expired order created:", fixtureOrderId);

    // ==========================================================
    // SECTION 5: EXECUTE THE CLEANUP SERVICE TWICE
    //
    // Expected:
    // First run  -> cancels 1 expired order.
    // Second run -> cancels 0 orders.
    // ==========================================================

    const firstRun = await releaseExpiredReservations();

    const secondRun = await releaseExpiredReservations();

    // ==========================================================
    // SECTION 6: VERIFY ORDER AND INVENTORY
    // ==========================================================

    const orderAfter = await prisma.order.findUnique({
        where: {
            id: fixtureOrderId,
        },

        select: {
            status: true,
        },
    });

    const inventoryAfter = await prisma.inventory.findUnique({
        where: {
            variantId: variant.id,
        },

        select: {
            reserved: true,
        },
    });

    const passed =
        firstRun === 1 &&
        secondRun === 0 &&
        orderAfter?.status === "CANCELLED" &&
        inventoryAfter?.reserved === originalReserved;

    console.log("\nLOUIS CLUVON — EXPIRATION TEST RESULTS");

    console.table({
        reservedBefore: originalReserved,
        firstCleanupCancelled: firstRun,
        secondCleanupCancelled: secondRun,
        orderCancelled: orderAfter?.status === "CANCELLED",
        reservedAfter: inventoryAfter?.reserved,
    });

    // ----------------------------------------------------------
    // SECTION 6.1: STOP ON FAILURE
    //
    // Leave the fixture in the database for debugging.
    // Never silently manipulate inventory after a failed test.
    // ----------------------------------------------------------

    if (!passed) {
        throw new Error(
            `Test failed. Inspect order ${fixtureOrderId} before retrying.`,
        );
    }

    // ==========================================================
    // SECTION 7: DELETE THE SUCCESSFUL TEST FIXTURE
    //
    // Inventory has already been restored by the cleanup
    // service. We only remove the test order and its items.
    // ==========================================================

    await prisma.$transaction(async (tx) => {

        await tx.orderItem.deleteMany({
            where: {
                orderId: fixtureOrderId,
            },
        });

        await tx.order.delete({
            where: {
                id: fixtureOrderId,
            },
        });
    });

    console.log("Temporary test order removed.");
    console.log("Expired reservation test passed: true");
}

// ============================================================
// SECTION 8: EXECUTE AND DISCONNECT
// ============================================================

main()
    .catch((error) => {
        console.error("Expiration integration test failed:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
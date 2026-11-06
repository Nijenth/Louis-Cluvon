
/**
 * ============================================================
 * LOUIS CLUVON — EMPTY RESERVATION CLEANUP TEST
 *
 * File: backend/scripts/testEmptyReservationCleanup.ts
 *
 * PURPOSE:
 * Verify that the cleanup service handles an empty
 * orders database without changing inventory.
 *
 * SAFETY:
 * Refuse to run unless there are zero orders and
 * zero reserved inventory units.
 *
 * IMPORTANT:
 * The cleanup service can modify expired orders.
 * This test is intended only for our isolated
 * development database with no active order creation.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { prisma } from "../src/db/prisma.js";

import { releaseExpiredReservations }
    from "../src/checkout/releaseExpiredReservations.js";

// ============================================================
// SECTION 2: RUN THE TEST
// ============================================================

async function main() {

    // SECTION 2.1: INSPECT DATABASE BEFORE TESTING

    const ordersBefore = await prisma.order.count();

    const inventoryBefore = await prisma.inventory.aggregate({
        _sum: {
            reserved: true,
        },
    });

    const reservedBefore =
        inventoryBefore._sum.reserved ?? 0;

    // SECTION 2.2: REQUIRE AN EMPTY BASELINE

    if (ordersBefore !== 0 || reservedBefore !== 0) {
        throw new Error(
            "Test aborted: database is not in the expected empty state",
        );
    }

    // SECTION 2.3: EXECUTE CLEANUP SERVICE

    const cancelled = await releaseExpiredReservations();

    // SECTION 2.4: INSPECT DATABASE AFTER TESTING

    const ordersAfter = await prisma.order.count();

    const inventoryAfter = await prisma.inventory.aggregate({
        _sum: {
            reserved: true,
        },
    });

    const reservedAfter =
        inventoryAfter._sum.reserved ?? 0;

    // SECTION 2.5: VERIFY RESULTS

    const passed =
        cancelled === 0 &&
        ordersAfter === 0 &&
        reservedAfter === 0;

    // SECTION 2.6: DISPLAY RESULTS

    console.log("\nLOUIS CLUVON — EMPTY CLEANUP TEST");

    console.table({
        ordersBefore,
        reservedBefore,
        cancelled,
        ordersAfter,
        reservedAfter,
    });

    console.log("Empty cleanup test passed:", passed);

    if (!passed) {
        process.exitCode = 1;
    }
}

// ============================================================
// SECTION 3: EXECUTE AND DISCONNECT
// ============================================================

main()
    .catch((error) => {
        console.error("Cleanup test failed:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });

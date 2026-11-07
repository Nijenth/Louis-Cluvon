
/**
 * ============================================================
 * LOUIS CLUVON — RESERVATION INSPECTION
 * File: backend/scripts/inspectReservations.ts
 *
 * PURPOSE:
 * Inspect orders and reserved inventory before testing
 * the expired-reservation cleanup service.
 *
 * SAFETY:
 * READ-ONLY.
 * Does not create, cancel or modify database records.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORT PRISMA
// ============================================================

// This is an entry point, so it loads backend/.env itself.
// ES modules evaluate imports in order: env loads before Prisma.
import "dotenv/config";
import { prisma } from "../src/db/prisma.js";

// ============================================================
// SECTION 2: READ DATABASE STATE
// ============================================================

async function main() {

    // SECTION 2.1: COUNT ALL ORDERS
    const totalOrders = await prisma.order.count();

    // SECTION 2.2: COUNT UNPAID PENDING ORDERS
    const pendingOrders = await prisma.order.count({
        where: {
            status: "PENDING_PAYMENT",
        },
    });

    // SECTION 2.3: COUNT EXPIRED UNPAID ORDERS
    const expiredOrders = await prisma.order.count({
        where: {
            status: "PENDING_PAYMENT",
            reservationExpiresAt: {
                lte: new Date(),
            },
        },
    });

    // SECTION 2.4: COUNT CANCELLED ORDERS
    const cancelledOrders = await prisma.order.count({
        where: {
            status: "CANCELLED",
        },
    });

    // SECTION 2.5: READ TOTAL RESERVED INVENTORY
    const inventory = await prisma.inventory.aggregate({
        _sum: {
            reserved: true,
        },
    });

    // ==========================================================
    // SECTION 3: DISPLAY RESULTS
    // ==========================================================

    console.log("\nLOUIS CLUVON — RESERVATION AUDIT");

    console.table({
        totalOrders,
        pendingOrders,
        expiredOrders,
        cancelledOrders,
        totalReservedUnits: inventory._sum.reserved ?? 0,
    });

    console.log("Inspection complete. No records modified.");
}

// ============================================================
// SECTION 4: EXECUTE AND CLOSE DATABASE CONNECTION
// ============================================================

main()
    .catch((error) => {
        console.error("Reservation inspection failed:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });

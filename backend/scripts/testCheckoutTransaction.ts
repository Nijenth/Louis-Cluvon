
/**
 * ============================================================
 * LOUIS CLUVON — CHECKOUT TRANSACTION INTEGRATION TEST
 *
 * File: backend/scripts/testCheckoutTransaction.ts
 *
 * PURPOSE:
 * Test pending-order creation with an isolated customer.
 *
 * VERIFIES:
 * 1. Order creation
 * 2. Inventory reservation
 * 3. Cart clearing
 * 4. Idempotent checkout
 * 5. Expiration and stock restoration
 *
 * SAFETY:
 * Development database only.
 * Requires zero existing orders and reservations.
 * Does not modify John's cart.
 *
 * On failure, retain test records for investigation.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { randomBytes, randomUUID } from "node:crypto";

import { prisma } from "../src/db/prisma.js";

// ============================================================
// SECTION: CHECKOUT SERVICE AND EXPECTED ERROR TYPE
// ============================================================

import {
    createPendingOrder,
    CheckoutRejectedError,
} from "../src/checkout/createPendingOrder.js";

import { releaseExpiredReservations }
    from "../src/checkout/releaseExpiredReservations.js";

// ============================================================
// SECTION 2: CONFIGURATION
// ============================================================

const DATABASE_NAME = "louis_cluvon_dev";

const TEST_SKU = "LC01-M-SUI-007-CST-44";

// ============================================================
// SECTION 3: ASSERTION HELPER
//
// PURPOSE:
// Stop immediately when an expected condition is false.
// ============================================================

function assert(
    condition: unknown,
    message: string,
): asserts condition {

    if (!condition) {
        throw new Error(`CHECKOUT TEST FAILED: ${message}`);
    }
}

// ============================================================
// SECTION 4: MAIN TEST
// ============================================================

async function main() {

    // ----------------------------------------------------------
    // SECTION 4.1: VERIFY DEVELOPMENT DATABASE
    // ----------------------------------------------------------

    assert(
        process.env.NODE_ENV !== "production",
        "Production execution is forbidden",
    );

    const databases = await prisma.$queryRaw<
        Array<{ name: string }>
    >`
    SELECT current_database() AS name
  `;

    assert(
        databases[0]?.name === DATABASE_NAME,
        "Incorrect database",
    );

    // ----------------------------------------------------------
    // SECTION 4.2: VERIFY SAFE TEST BASELINE
    //
    // PURPOSE:
    // Allow historical cancelled orders while ensuring
    // no active reservations interfere with this test.
    //
    // SAFETY:
    // Never delete existing customer orders or inventory.
    // ----------------------------------------------------------

    // Check for active unpaid orders.
    const existingPendingOrders = await prisma.order.count({
        where: {
            status: "PENDING_PAYMENT",
        },
    });

    // Check existing inventory reservations.
    const startingInventory = await prisma.inventory.aggregate({
        _sum: {
            reserved: true,
        },
    });

    // Historical CANCELLED orders are allowed.
    assert(
        existingPendingOrders === 0,
        "Existing pending-payment orders detected",
    );

    // No stock should already be reserved.
    assert(
        (startingInventory._sum.reserved ?? 0) === 0,
        "Existing stock reservations detected",
    );

    // ----------------------------------------------------------
    // SECTION 4.3: FIND A REAL PRODUCT VARIANT
    // ----------------------------------------------------------

    const variant = await prisma.productVariant.findUnique({
        where: {
            sku: TEST_SKU,
        },

        select: {
            id: true,
            priceAmount: true,
            inventory: {
                select: {
                    onHand: true,
                    reserved: true,
                },
            },
        },
    });

    assert(variant, "Test product variant not found");

    assert(
        variant.inventory &&
        variant.inventory.onHand - variant.inventory.reserved >= 1,
        "Insufficient test stock",
    );

    const reservedBefore = variant.inventory.reserved;

    // ==========================================================
    // SECTION 5: CREATE ISOLATED CUSTOMER FIXTURE
    //
    // This customer has:
    // - A unique test-only email
    // - An unusable placeholder password hash
    // - One delivery address
    // - One cart containing one Meridian Suit
    //
    // The nested creation is atomic.
    // ==========================================================

    const testUser = await prisma.user.create({
        data: {

            email:
                `checkout-${randomBytes(12).toString("hex")}@example.invalid`,

            passwordHash:
                `disabled-test-account-${randomBytes(16).toString("hex")}`,

            displayName: "Checkout Integration Test",

            addresses: {
                create: {
                    recipientName: "Test Customer",
                    line1: "Integration Test Address",
                    city: "Test City",
                    postalCode: "000000",
                    countryCode: "IN",
                },
            },

            cart: {
                create: {
                    items: {
                        create: {
                            variantId: variant.id,
                            quantity: 1,
                        },
                    },
                },
            },
        },

        select: {
            id: true,
            addresses: {
                select: {
                    id: true,
                },
            },
            cart: {
                select: {
                    id: true,
                },
            },
        },
    });

    const addressId = testUser.addresses[0]?.id;
    const cartId = testUser.cart?.id;

    assert(addressId, "Test address was not created");
    assert(cartId, "Test cart was not created");

    console.log("Temporary customer created.");


    // ==========================================================
    // SECTION 5.1: REJECT AN UNKNOWN DELIVERY ADDRESS
    //
    // PURPOSE:
    // Verify checkout rejects an address the customer does
    // not own, without modifying orders, stock or cart items.
    // ==========================================================

    const stockBeforeRejection =
        await prisma.inventory.findUnique({
            where: { variantId: variant.id },
            select: { reserved: true },
        });

    let rejectedStatus: number | null = null;

    // ----------------------------------------------------------
    // SECTION 5.2: ATTEMPT INVALID CHECKOUT
    //
    // randomUUID() is not one of our customer's saved
    // address IDs.
    // ----------------------------------------------------------

    try {
        await createPendingOrder(testUser.id, {
            addressId: randomUUID(),
            idempotencyKey: randomUUID(),
        });
    } catch (error) {
        if (error instanceof CheckoutRejectedError) {
            rejectedStatus = error.httpStatus;
        } else {
            throw error;
        }
    }

    // ----------------------------------------------------------
    // SECTION 5.3: VERIFY EXPECTED REJECTION
    // ----------------------------------------------------------

    assert(
        rejectedStatus === 404,
        "Invalid address did not produce HTTP 404",
    );

    // ----------------------------------------------------------
    // SECTION 5.4: VERIFY NO DATABASE SIDE EFFECTS
    // ----------------------------------------------------------

    const ordersAfterRejection = await prisma.order.count({
        where: { userId: testUser.id },
    });

    const cartItemsAfterRejection =
        await prisma.cartItem.count({
            where: { cartId },
        });

    const stockAfterRejection =
        await prisma.inventory.findUnique({
            where: { variantId: variant.id },
            select: { reserved: true },
        });

    assert(
        ordersAfterRejection === 0,
        "Rejected checkout created an order",
    );

    assert(
        cartItemsAfterRejection === 1,
        "Rejected checkout modified the cart",
    );

    assert(
        stockAfterRejection?.reserved ===
        stockBeforeRejection?.reserved,
        "Rejected checkout modified reserved inventory",
    );

    console.log("Rejected checkout safety test passed.");


    // ==========================================================
    // SECTION 6: EXECUTE FIRST CHECKOUT
    // ==========================================================

    const idempotencyKey = randomUUID();

    const firstCheckout = await createPendingOrder(
        testUser.id,
        {
            addressId,
            idempotencyKey,
        },
    );

    // ----------------------------------------------------------
    // SECTION 6.1: VERIFY CREATED ORDER
    // ----------------------------------------------------------

    assert(
        firstCheckout.repeated === false,
        "First checkout was unexpectedly marked repeated",
    );

    assert(
        firstCheckout.order.status === "PENDING_PAYMENT",
        "Unexpected order status",
    );

    const orderId = firstCheckout.order.id;

    const savedOrder = await prisma.order.findUnique({
        where: {
            id: orderId,
        },

        select: {
            userId: true,
            status: true,
            totalAmount: true,
            shippingRecipientName: true,
            items: {
                select: {
                    variantId: true,
                    quantity: true,
                    unitPriceAmount: true,
                },
            },
        },
    });

    assert(savedOrder, "Order was not saved");

    assert(
        savedOrder.userId === testUser.id &&
        savedOrder.status === "PENDING_PAYMENT" &&
        savedOrder.totalAmount === variant.priceAmount &&
        savedOrder.shippingRecipientName === "Test Customer" &&
        savedOrder.items.length === 1 &&
        savedOrder.items[0]?.variantId === variant.id &&
        savedOrder.items[0]?.quantity === 1 &&
        savedOrder.items[0]?.unitPriceAmount === variant.priceAmount,
        "Order contents do not match the cart and address",
    );

    // ----------------------------------------------------------
    // SECTION 6.2: VERIFY INVENTORY RESERVATION
    // ----------------------------------------------------------

    const inventoryAfterCheckout =
        await prisma.inventory.findUnique({
            where: {
                variantId: variant.id,
            },
        });

    assert(
        inventoryAfterCheckout?.reserved === reservedBefore + 1,
        "Checkout did not reserve exactly one unit",
    );

    // ----------------------------------------------------------
    // SECTION 6.3: VERIFY CART CLEARING
    // ----------------------------------------------------------

    const remainingCartItems = await prisma.cartItem.count({
        where: {
            cartId,
        },
    });

    assert(
        remainingCartItems === 0,
        "Purchased cart items were not cleared",
    );

    console.log("First checkout passed.");

    // ==========================================================
    // SECTION 7: TEST IDEMPOTENCY
    //
    // Retry with the exact same customer and key.
    //
    // Expected:
    // Return existing order, without reserving stock again.
    // ==========================================================

    const repeatedCheckout = await createPendingOrder(
        testUser.id,
        {
            addressId,
            idempotencyKey,
        },
    );

    assert(
        repeatedCheckout.repeated === true,
        "Repeated checkout was not recognized",
    );

    assert(
        repeatedCheckout.order.id === orderId,
        "Repeated checkout returned a different order",
    );

    const orderCount = await prisma.order.count({
        where: {
            userId: testUser.id,
        },
    });

    const inventoryAfterRetry =
        await prisma.inventory.findUnique({
            where: {
                variantId: variant.id,
            },
        });

    assert(orderCount === 1, "Duplicate order created");

    assert(
        inventoryAfterRetry?.reserved === reservedBefore + 1,
        "Repeated checkout reserved inventory again",
    );

    console.log("Idempotency test passed.");

    // ==========================================================
    // SECTION 8.0: VERIFY UNEXPIRED ORDER IS NOT CANCELLED
    //
    // PURPOSE:
    // Catch timezone bugs that cancel inventory reservations
    // before their 15-minute expiration deadline.
    // ==========================================================

    // Run cleanup while the order is still within its
    // original 15-minute reservation period.
    const prematureCancellationCount =
        await releaseExpiredReservations();

    // No orders should have expired in this isolated test.
    assert(
        prematureCancellationCount === 0,
        "Cleanup cancelled an order before expiration",
    );

    // Verify our test order is still pending payment.
    const activeOrder = await prisma.order.findUnique({
        where: {
            id: orderId,
        },
        select: {
            status: true,
        },
    });

    assert(
        activeOrder?.status === "PENDING_PAYMENT",
        "Unexpired order was cancelled prematurely",
    );

    console.log("Unexpired reservation protection passed.");

    // ==========================================================
    // SECTION 8: EXPIRE THE TEST ORDER
    //
    // We deliberately move the test reservation expiry
    // into the past to simulate an unpaid customer.
    // ==========================================================

    await prisma.order.update({
        where: {
            id: orderId,
        },

        data: {
            reservationExpiresAt: new Date(Date.now() - 60_000),
        },
    });

    // ----------------------------------------------------------
    // SECTION 8.1: RUN EXPIRATION CLEANUP
    // ----------------------------------------------------------

    const cancelled = await releaseExpiredReservations();

    assert(cancelled === 1, "Expected one cancelled order");

    // ----------------------------------------------------------
    // SECTION 8.2: VERIFY ORDER CANCELLATION
    // ----------------------------------------------------------

    const expiredOrder = await prisma.order.findUnique({
        where: {
            id: orderId,
        },

        select: {
            status: true,
        },
    });

    assert(
        expiredOrder?.status === "CANCELLED",
        "Expired order was not cancelled",
    );

    // ----------------------------------------------------------
    // SECTION 8.3: VERIFY STOCK RESTORATION
    // ----------------------------------------------------------

    const restoredInventory =
        await prisma.inventory.findUnique({
            where: {
                variantId: variant.id,
            },
        });

    assert(
        restoredInventory?.reserved === reservedBefore,
        "Inventory reservation was not restored",
    );

    console.log("Reservation expiration passed.");

    // ==========================================================
    // SECTION 9: REMOVE TEMPORARY TEST DATA
    //
    // The order was cancelled and its inventory released.
    // The test customer and their records can now be removed.
    // ==========================================================

    await prisma.$transaction(async (tx) => {

        await tx.orderItem.deleteMany({
            where: {
                orderId,
            },
        });

        await tx.order.delete({
            where: {
                id: orderId,
            },
        });

        // Cart and address records cascade when the user is deleted.
        await tx.user.delete({
            where: {
                id: testUser.id,
            },
        });

    });

    // ==========================================================
    // SECTION 10: FINAL RESULT
    // ==========================================================

    console.log("\nLOUIS CLUVON — CHECKOUT TEST RESULTS");

    console.table({
        orderCreated: true,
        inventoryReserved: true,
        cartCleared: true,
        idempotencyPassed: true,
        expirationPassed: true,
        testDataRemoved: true,
    });

    console.log("Checkout transaction test passed: true");
}

// ============================================================
// SECTION 11: EXECUTE AND DISCONNECT
//
// On failure, preserve the fixture for investigation.
// ============================================================

main()
    .catch((error) => {
        console.error("Checkout integration test failed:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
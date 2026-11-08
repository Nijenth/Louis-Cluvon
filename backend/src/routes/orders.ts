/**
 * ============================================================
 * LOUIS CLUVON — CUSTOMER ORDERS API
 * File: backend/src/routes/orders.ts
 *
 * PURPOSE:
 * Let authenticated customers retrieve their own orders.
 *
 * SECURITY:
 * - Customer identity comes from a verified login session.
 * - Never trust userId supplied by the browser.
 * - Never return another customer's orders.
 *
 * DEBUGGING:
 * Search "SECTION:" to find individual route responsibilities.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { runtimeEnvironment } from "../runtimeEnvironment.js";
import { Router } from "express";

import { prisma } from "../db/prisma.js";

import { resolveCustomerId } from "../auth/customerSession.js";

// ============================================================
// SECTION: CHECKOUT REQUEST VALIDATOR IMPORT
//
// PURPOSE:
// Reject malformed or unexpected checkout input.
// ============================================================

import { validateCheckoutRequest } from
    "../checkout/validateCheckoutRequest.js";

// ============================================================
// SECTION: PENDING ORDER CREATION SERVICE
//
// PURPOSE:
// Create unpaid orders and reserve inventory atomically.
// ============================================================

import {
    createPendingOrder,
    CheckoutRejectedError,
} from "../checkout/createPendingOrder.js";
import { checkoutLimiter, paymentLimiter } from "../http/rateLimits.js";
import { getPaymentGateway } from "../payments/paymentGateway.js";
import { startCheckoutPayment } from "../payments/startCheckoutPayment.js";

// ============================================================
// SECTION 2: CREATE EXPRESS ROUTER
// ============================================================

const router = Router();

// ============================================================
// SECTION 3: GET CUSTOMER ORDER HISTORY
//
// METHOD: GET
// ENDPOINT: /api/orders
//
// PURPOSE:
// Return recent orders belonging to the signed-in customer.
//
// NOTE:
// We have no checkout endpoint yet, so new customers will
// receive an empty array.
// ============================================================

router.get("/", async (req, res) => {
    // Order history is private customer data.
    res.set("Cache-Control", "no-store");

    try {
        // --------------------------------------------------------
        // SECTION 3.1: VERIFY CUSTOMER SESSION
        // --------------------------------------------------------

        const customerId = await resolveCustomerId(req);

        if (!customerId) {
            return res.status(401).json({
                error: "Authentication required",
            });
        }

        // --------------------------------------------------------
        // SECTION 3.2: READ CUSTOMER ORDERS
        //
        // SECURITY:
        // The userId comes from our trusted session resolver.
        // Do not take it from req.query or req.body.
        // --------------------------------------------------------

        const orders = await prisma.order.findMany({
            where: {
                userId: customerId,
            },

            orderBy: {
                createdAt: "desc",
            },

            take: 20,

            // Return only the fields needed for order history.
            select: {
                orderNumber: true,
                status: true,
                currency: true,
                totalAmount: true,
                createdAt: true,
            },
        });

        // --------------------------------------------------------
        // SECTION 3.3: RETURN ORDER HISTORY
        // --------------------------------------------------------

        return res.status(200).json({
            orders,
        });
    } catch (error) {

        // ====================================================
        // SECTION 3.4: HANDLE ORDER HISTORY ERRORS
        //
        // PURPOSE:
        // Log unexpected database errors without revealing
        // internal implementation details to customers.
        // ====================================================

        console.error("Failed to retrieve customer orders:", error);

        return res.status(500).json({
            error: "Unable to retrieve orders",
        });
    }
});

// ============================================================
// GET /api/orders/:orderNumber
//
// One order with its items and delivery snapshot, for the
// order confirmation page. Only the owner can read it; other
// customers get the same 404 as a missing order.
// ============================================================

const ORDER_NUMBER_PATTERN = /^LC-[0-9A-F]{16}$/;

router.get("/:orderNumber", async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
        const customerId = await resolveCustomerId(req);

        if (!customerId) {
            return res.status(401).json({
                error: "Authentication required",
            });
        }

        const { orderNumber } = req.params;

        if (!ORDER_NUMBER_PATTERN.test(orderNumber)) {
            return res.status(404).json({
                error: "Order not found",
            });
        }

        const order = await prisma.order.findFirst({
            where: {
                orderNumber,
                userId: customerId,
            },
            select: {
                orderNumber: true,
                status: true,
                currency: true,
                subtotalAmount: true,
                shippingAmount: true,
                taxAmount: true,
                totalAmount: true,
                reservationExpiresAt: true,
                paidAt: true,
                createdAt: true,
                shippingRecipientName: true,
                shippingLine1: true,
                shippingLine2: true,
                shippingCity: true,
                shippingRegion: true,
                shippingPostalCode: true,
                shippingCountryCode: true,
                items: {
                    orderBy: {
                        productName: "asc",
                    },
                    select: {
                        productName: true,
                        sku: true,
                        selectedOptions: true,
                        quantity: true,
                        unitPriceAmount: true,
                        lineTotalAmount: true,
                    },
                },
            },
        });

        if (!order) {
            return res.status(404).json({
                error: "Order not found",
            });
        }

        return res.status(200).json({
            order,
        });
    } catch (error) {
        console.error("Failed to retrieve order:", error);

        return res.status(500).json({
            error: "Unable to retrieve order",
        });
    }
});

// ============================================================
// POST /api/orders/:orderNumber/payment
//
// Start (or resume) Stripe payment for one of the customer's
// pending orders. Returns the hosted Checkout URL; the browser
// redirects there. Amounts come from the stored order.
// ============================================================

router.post("/:orderNumber/payment", paymentLimiter, async (req, res) => {
    res.set("Cache-Control", "no-store");

    // Same browser-mutation policy as checkout.
    if (req.get("origin") !== runtimeEnvironment.storefrontOrigin) {
        return res.status(403).json({
            error: "Origin not allowed",
        });
    }

    try {
        const customerId = await resolveCustomerId(req);

        if (!customerId) {
            return res.status(401).json({
                error: "Authentication required",
            });
        }

        const orderNumber = req.params.orderNumber;

        if (typeof orderNumber !== "string" || !ORDER_NUMBER_PATTERN.test(orderNumber)) {
            return res.status(404).json({
                error: "Order not found",
            });
        }

        const gateway = getPaymentGateway();

        if (!gateway) {
            return res.status(503).json({
                error: "Online payment is not available yet",
            });
        }

        const { url } = await startCheckoutPayment({
            userId: customerId,
            orderNumber,
            storefrontOrigin: runtimeEnvironment.storefrontOrigin,
            gateway,
        });

        return res.status(200).json({
            url,
        });
    } catch (error) {
        if (error instanceof CheckoutRejectedError) {
            return res.status(error.httpStatus).json({
                error: error.message,
            });
        }

        console.error("Unable to start payment:", error);

        return res.status(502).json({
            error: "Unable to start payment. Please try again",
        });
    }
});

// ============================================================
// SECTION: POST CUSTOMER CHECKOUT
//
// METHOD: POST
// ENDPOINT: /api/orders/checkout
//
// PURPOSE:
// Validate the authentication and request structure before
// allowing customers to create an order.
//
// IMPORTANT:
// Creates a pending-payment order and reserves stock. It is
// enabled only in development until payments are integrated,
// so production returns 501 after validation.
// ============================================================

router.post("/checkout", checkoutLimiter, async (req, res) => {
    // ----------------------------------------------------------
    // SECTION 1: DISABLE RESPONSE CACHING
    // ----------------------------------------------------------

    res.set("Cache-Control", "no-store");

    // ----------------------------------------------------------
    // SECTION 2: VERIFY REQUEST ORIGIN
    //
    // SECURITY:
    // Reject requests from unexpected browser origins.
    // This helps protect cookie-authenticated POST requests
    // against cross-site request forgery (CSRF).
    // ----------------------------------------------------------

    const allowedOrigin = runtimeEnvironment.storefrontOrigin;

    if (req.get("origin") !== allowedOrigin) {
        return res.status(403).json({
            error: "Origin not allowed",
        });
    }

    try {
        // --------------------------------------------------------
        // SECTION 3: VERIFY AUTHENTICATED CUSTOMER
        //
        // SECURITY:
        // Identify the customer from their valid login session.
        // Never accept a userId from the request body.
        // --------------------------------------------------------

        const customerId = await resolveCustomerId(req);

        if (!customerId) {
            return res.status(401).json({
                error: "Authentication required",
            });
        }

        // --------------------------------------------------------
        // SECTION 4: REQUIRE JSON CONTENT TYPE
        // --------------------------------------------------------

        if (!req.is("application/json")) {
            return res.status(415).json({
                error: "JSON request required",
            });
        }

        // --------------------------------------------------------
        // SECTION 5: VALIDATE CHECKOUT REQUEST
        //
        // Only addressId and idempotencyKey are allowed.
        // Prices, quantities, totals and userId are forbidden.
        // --------------------------------------------------------

        const validation = validateCheckoutRequest(req.body);

        if (!validation.ok) {
            return res.status(400).json({
                error: validation.error,
            });
        }


        // ====================================================
        // SECTION 6: DEVELOPMENT-ONLY CHECKOUT SAFEGUARD
        //
        // PURPOSE:
        // Allow pending-order testing locally while keeping
        // production checkout disabled.
        //
        // IMPORTANT:
        // PENDING_PAYMENT does not mean payment succeeded.
        // ====================================================

        if (!runtimeEnvironment.developmentFeaturesEnabled) {
            return res.status(501).json({
                error: "Checkout is not available yet",
            });
        }

        // ====================================================
        // SECTION 7: CREATE PENDING ORDER
        //
        // The service handles:
        // - Customer transaction locking
        // - Idempotency
        // - Delivery address ownership
        // - Server-side price calculations
        // - Atomic inventory reservation
        // - Order and item creation
        // - Cart clearing
        //
        // All database writes belong to one transaction.
        // ====================================================

        const result = await createPendingOrder(
            customerId,
            validation.value,
        );

        // ====================================================
        // SECTION 8: RETURN CHECKOUT RESULT
        //
        // 201: A new pending order was created.
        // 200: An earlier request with the same idempotency
        //      key already created the order.
        //
        // No payment is collected by this endpoint.
        // ====================================================

        // The internal id stays on the server; the order number is
        // the public identifier.
        const { id: _internalId, ...publicOrder } = result.order;

        return res.status(result.repeated ? 200 : 201).json({
            order: publicOrder,
            repeated: result.repeated,
        });


    } catch (error) {

        // ====================================================
        // SECTION 9: HANDLE EXPECTED CHECKOUT REJECTIONS
        //
        // PURPOSE:
        // Convert checkout business-rule failures into
        // appropriate HTTP responses.
        //
        // EXAMPLES:
        // 404 - Delivery address not found
        // 409 - Empty shopping cart or insufficient stock
        // ====================================================

        if (error instanceof CheckoutRejectedError) {
            return res.status(error.httpStatus).json({
                error: error.message,
            });
        }

        // ====================================================
        // SECTION 10: HANDLE UNEXPECTED SERVER ERRORS
        //
        // PURPOSE:
        // Log unexpected failures without exposing internal
        // database or application information to customers.
        // ====================================================

        console.error("Checkout request failed:", error);

        return res.status(500).json({
            error: "Unable to process checkout",
        });
    }
});

// ============================================================
// SECTION 4: EXPORT ROUTER
// ============================================================

export default router;
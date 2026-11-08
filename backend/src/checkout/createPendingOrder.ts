
/**
 * ============================================================
 * LOUIS CLUVON — PENDING ORDER CREATION SERVICE
 * File: backend/src/checkout/createPendingOrder.ts
 *
 * PURPOSE:
 * Convert a customer's cart into a pending-payment order
 * within a single PostgreSQL transaction.
 *
 * IMPORTANT:
 * This service is NOT connected to the checkout route yet.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS AND CONFIGURATION
// ============================================================

import { randomBytes } from "node:crypto";

import { prisma } from "../db/prisma.js";
import { compareVariantIds } from "../inventory/lockOrder.js";

import type { Prisma } from "../generated/prisma/client.js";

import type { CheckoutInput } from "./validateCheckoutRequest.js";

// PostgreSQL INTEGER maximum, used for monetary amounts.
const MAX_AMOUNT = 2_147_483_647;

// Initial unpaid reservation duration: 15 minutes.
const RESERVATION_DURATION_MS = 15 * 60 * 1000;

// ============================================================
// SECTION 2: EXPECTED CHECKOUT ERRORS
//
// PURPOSE:
// Distinguish customer-facing validation failures from
// unexpected database or programming errors.
// ============================================================

export class CheckoutRejectedError extends Error {
    constructor(
        public readonly httpStatus: number,
        message: string,
    ) {
        super(message);
        this.name = "CheckoutRejectedError";
    }
}

// ============================================================
// SECTION 2B: CHECKOUT KEY REPLAY CHECK
// ============================================================

type AddressSnapshotSource = {
    recipientName: string;
    phone: string | null;
    line1: string;
    line2: string | null;
    city: string;
    region: string | null;
    postalCode: string;
    countryCode: string;
};

type OrderShippingSnapshot = {
    shippingRecipientName: string;
    shippingPhone: string | null;
    shippingLine1: string;
    shippingLine2: string | null;
    shippingCity: string;
    shippingRegion: string | null;
    shippingPostalCode: string;
    shippingCountryCode: string;
};

// True when an order's shipping snapshot was copied from this address.
function addressMatchesOrder(
    address: AddressSnapshotSource,
    order: OrderShippingSnapshot,
): boolean {
    return (
        address.recipientName === order.shippingRecipientName &&
        address.phone === order.shippingPhone &&
        address.line1 === order.shippingLine1 &&
        address.line2 === order.shippingLine2 &&
        address.city === order.shippingCity &&
        address.region === order.shippingRegion &&
        address.postalCode === order.shippingPostalCode &&
        address.countryCode === order.shippingCountryCode
    );
}

// ============================================================
// SECTION 3: CREATE A PENDING-PAYMENT ORDER
//
// SECURITY:
// userId must come from resolveCustomerId(req).
// input must come from validateCheckoutRequest(req.body).
//
// ATOMICITY:
// Throwing inside the transaction rolls back all writes.
// ============================================================

export async function createPendingOrder(
    userId: string,
    input: CheckoutInput,
) {
    return prisma.$transaction(
        async (tx) => {

            // --------------------------------------------------------
            // SECTION 3.1: SERIALIZE CHECKOUTS FOR THIS CUSTOMER
            //
            // FOR UPDATE locks the customer row until the transaction
            // ends. Concurrent checkouts using this same lock wait.
            // --------------------------------------------------------

            const users = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${userId}
        FOR UPDATE
      `;

            if (users.length !== 1) {
                throw new CheckoutRejectedError(
                    401,
                    "Authentication required",
                );
            }

            // --------------------------------------------------------
            // SECTION 3.2: HANDLE REPEATED CHECKOUT REQUESTS
            //
            // Check this BEFORE reading the current cart.
            // A successful first checkout may already have emptied it.
            // --------------------------------------------------------

            const existingOrder = await tx.order.findUnique({
                where: {
                    userId_idempotencyKey: {
                        userId,
                        idempotencyKey: input.idempotencyKey,
                    },
                },
                select: {
                    id: true,
                    orderNumber: true,
                    status: true,
                    currency: true,
                    totalAmount: true,
                    reservationExpiresAt: true,
                    shippingRecipientName: true,
                    shippingPhone: true,
                    shippingLine1: true,
                    shippingLine2: true,
                    shippingCity: true,
                    shippingRegion: true,
                    shippingPostalCode: true,
                    shippingCountryCode: true,
                },
            });

            if (existingOrder) {
                // A key may only replay the request it was first used
                // for. The cart is already empty after a successful
                // checkout, so the delivery address is the intent we
                // can still compare: it must be the customer's own
                // address with the same details the order captured.
                const requestedAddress = await tx.customerAddress.findFirst({
                    where: {
                        id: input.addressId,
                        userId,
                    },
                });

                if (
                    !requestedAddress ||
                    !addressMatchesOrder(requestedAddress, existingOrder)
                ) {
                    throw new CheckoutRejectedError(
                        409,
                        "This checkout key was already used for a different request",
                    );
                }

                const {
                    shippingRecipientName: _recipientName,
                    shippingPhone: _phone,
                    shippingLine1: _line1,
                    shippingLine2: _line2,
                    shippingCity: _city,
                    shippingRegion: _region,
                    shippingPostalCode: _postalCode,
                    shippingCountryCode: _countryCode,
                    ...order
                } = existingOrder;

                return {
                    order,
                    repeated: true,
                };
            }

            // --------------------------------------------------------
            // SECTION 3.3: VERIFY ADDRESS OWNERSHIP
            //
            // Read the full address inside the transaction so its
            // details can be copied into the permanent order.
            // --------------------------------------------------------

            const address = await tx.customerAddress.findFirst({
                where: {
                    id: input.addressId,
                    userId,
                },
            });

            if (!address) {
                throw new CheckoutRejectedError(
                    404,
                    "Delivery address not found",
                );
            }

            // --------------------------------------------------------
            // SECTION 3.4: LOAD THE CUSTOMER'S CART
            //
            // Prices and product information come from PostgreSQL,
            // never from the incoming browser request.
            // --------------------------------------------------------

            const cart = await tx.cart.findUnique({
                where: {
                    userId,
                },
                select: {
                    id: true,
                    items: {
                        select: {
                            variantId: true,
                            quantity: true,
                            variant: {
                                select: {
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
                                },
                            },
                        },
                    },
                },
            });

            if (!cart || cart.items.length === 0) {
                throw new CheckoutRejectedError(
                    409,
                    "Your shopping bag is empty",
                );
            }

            // --------------------------------------------------------
            // SECTION 3.5: VALIDATE ITEMS AND CALCULATE SUBTOTAL
            //
            // Sort variants to maintain a consistent lock order
            // when different customers purchase multiple products.
            // --------------------------------------------------------

            const items = [...cart.items].sort((a, b) =>
                compareVariantIds(a.variantId, b.variantId),
            );

            const currency = items[0]?.variant.currency;

            if (!currency || !/^[A-Z]{3}$/.test(currency)) {
                throw new CheckoutRejectedError(
                    409,
                    "Invalid cart currency",
                );
            }

            let subtotalAmount = 0;

            for (const item of items) {
                const { variant, quantity } = item;

                if (!variant.product.isPublished) {
                    throw new CheckoutRejectedError(
                        409,
                        "An item is no longer available",
                    );
                }

                if (
                    !Number.isInteger(quantity) ||
                    quantity < 1 ||
                    quantity > 10
                ) {
                    throw new CheckoutRejectedError(
                        409,
                        "Invalid cart quantity",
                    );
                }

                if (variant.currency !== currency) {
                    throw new CheckoutRejectedError(
                        409,
                        "Mixed currencies are not supported",
                    );
                }

                const lineTotal = variant.priceAmount * quantity;

                if (
                    !Number.isSafeInteger(lineTotal) ||
                    lineTotal < 0 ||
                    subtotalAmount + lineTotal > MAX_AMOUNT
                ) {
                    throw new CheckoutRejectedError(
                        409,
                        "Invalid order amount",
                    );
                }

                subtotalAmount += lineTotal;
            }

            // --------------------------------------------------------
            // SECTION 3.6: ATOMICALLY RESERVE INVENTORY
            //
            // This UPDATE checks the stock AND increases reserved
            // within the same SQL statement.
            //
            // Concurrent updates to the same inventory row cannot
            // both reserve units that are no longer available.
            // --------------------------------------------------------

            for (const item of items) {
                const reservedRows = await tx.$queryRaw<
                    Array<{ variantId: string }>
                >`
          UPDATE "Inventory"
          SET
            "reserved" = "reserved" + ${item.quantity}::integer,
            -- Zone-less column storing UTC.
            "updatedAt" = (NOW() AT TIME ZONE 'UTC')
          WHERE "variantId" = ${item.variantId}
            AND "onHand" - "reserved" >= ${item.quantity}::integer
          RETURNING "variantId"
        `;

                if (reservedRows.length !== 1) {
                    throw new CheckoutRejectedError(
                        409,
                        "Insufficient stock",
                    );
                }
            }

            // --------------------------------------------------------
            // SECTION 3.7: CREATE ORDER AND HISTORICAL ITEM SNAPSHOTS
            //
            // Current product prices, names, options and delivery
            // details are copied into the new permanent order.
            //
            // Shipping and tax are zero for our development demo.
            // Production checkout will need real calculations.
            // --------------------------------------------------------

            const order = await tx.order.create({
                data: {
                    orderNumber:
                        `LC-${randomBytes(8).toString("hex").toUpperCase()}`,

                    userId,
                    idempotencyKey: input.idempotencyKey,
                    status: "PENDING_PAYMENT",

                    reservationExpiresAt: new Date(
                        Date.now() + RESERVATION_DURATION_MS,
                    ),

                    currency,
                    subtotalAmount,
                    shippingAmount: 0,
                    taxAmount: 0,
                    totalAmount: subtotalAmount,

                    shippingRecipientName: address.recipientName,
                    shippingPhone: address.phone,
                    shippingLine1: address.line1,
                    shippingLine2: address.line2,
                    shippingCity: address.city,
                    shippingRegion: address.region,
                    shippingPostalCode: address.postalCode,
                    shippingCountryCode: address.countryCode,

                    items: {
                        create: items.map((item) => ({
                            variantId: item.variantId,
                            productName: item.variant.product.name,
                            sku: item.variant.sku,

                            selectedOptions:
                                item.variant.options as Prisma.InputJsonValue,

                            quantity: item.quantity,
                            unitPriceAmount: item.variant.priceAmount,
                            lineTotalAmount:
                                item.variant.priceAmount * item.quantity,
                        })),
                    },
                },
                select: {
                    id: true,
                    orderNumber: true,
                    status: true,
                    currency: true,
                    totalAmount: true,
                    reservationExpiresAt: true,
                },
            });

            // --------------------------------------------------------
            // SECTION 3.8: CLEAR PURCHASED CART ITEMS
            //
            // Because this is inside the same transaction, failure
            // anywhere above will leave the customer's cart intact.
            // --------------------------------------------------------

            await tx.cartItem.deleteMany({
                where: {
                    cartId: cart.id,
                },
            });

            // --------------------------------------------------------
            // SECTION 3.9: RETURN THE CREATED ORDER
            // --------------------------------------------------------

            return {
                order,
                repeated: false,
            };
        },
        {
            // Allow sufficient time for database locks and queries.
            timeout: 20_000,
        },
    );
}

/**
 * ============================================================
 * LOUIS CLUVON — CUSTOMER CART TRANSACTION LOCK
 * File: backend/src/cart/withCustomerCartLock.ts
 *
 * PURPOSE:
 * Serialize database operations that modify one customer's
 * shopping cart.
 *
 * CONCURRENCY:
 * Cart mutations and checkout must acquire the same
 * customer-row lock before reading or changing cart items.
 *
 * IMPORTANT:
 * This helper does not modify any cart by itself.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { prisma } from "../db/prisma.js";

import type { Prisma } from "../generated/prisma/client.js";

// ============================================================
// SECTION 2: CUSTOMER LOCK ERROR
//
// PURPOSE:
// Identify the case where the customer no longer exists.
// ============================================================

export class CustomerCartLockError extends Error {
    constructor() {
        super("Customer account not found");

        this.name = "CustomerCartLockError";
    }
}

// ============================================================
// SECTION 3: RUN A CART OPERATION UNDER A CUSTOMER LOCK
//
// HOW IT WORKS:
//
// 1. Begin a PostgreSQL transaction.
// 2. Lock the customer's User row.
// 3. Execute the supplied database operation.
// 4. Commit everything if successful.
// 5. Roll back if the operation throws an error.
//
// The lock is held until the transaction ends.
// ============================================================

export async function withCustomerCartLock<T>(
    customerId: string,

    operation: (
        tx: Prisma.TransactionClient,
    ) => Promise<T>,

): Promise<T> {

    // ----------------------------------------------------------
    // SECTION 3.1: BEGIN DATABASE TRANSACTION
    // ----------------------------------------------------------

    return prisma.$transaction(
        async (tx) => {

            // ------------------------------------------------------
            // SECTION 3.2: ACQUIRE THE CUSTOMER ROW LOCK
            //
            // FOR UPDATE makes another transaction requesting
            // this same row lock wait until we finish.
            //
            // The parameter is safely passed through Prisma's
            // tagged SQL query.
            // ------------------------------------------------------

            const customers = await tx.$queryRaw<
                Array<{ id: string }>
            >`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${customerId}
        FOR UPDATE
      `;

            // ------------------------------------------------------
            // SECTION 3.3: VERIFY CUSTOMER EXISTS
            // ------------------------------------------------------

            if (customers.length !== 1) {
                throw new CustomerCartLockError();
            }

            // ------------------------------------------------------
            // SECTION 3.4: EXECUTE THE CART OPERATION
            //
            // CRITICAL:
            // The caller must use the provided 'tx' for ALL
            // database reads and writes that belong to this
            // cart mutation.
            //
            // Using the global 'prisma' client inside the callback
            // would bypass this transaction.
            // ------------------------------------------------------

            return operation(tx);
        },

        // --------------------------------------------------------
        // SECTION 3.5: TRANSACTION LIMITS
        //
        // maxWait: Maximum time waiting to acquire a connection.
        // timeout: Maximum duration of the transaction.
        // --------------------------------------------------------

        {
            maxWait: 10_000,
            timeout: 20_000,
        },
    );
}
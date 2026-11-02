/**
 * ============================================================
 * FILE: backend/src/auth/customerSession.ts
 *
 * PURPOSE:
 * Identify the authenticated customer from an existing
 * Louis Cluvon login session.
 *
 * SECURITY:
 * - Never trust a userId supplied by the frontend.
 * - Read the HttpOnly authentication cookie.
 * - Hash the session token before database lookup.
 * - Reject expired or revoked sessions.
 *
 * REUSED BY:
 * Customer profile, addresses, and future order endpoints.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import type { Request } from "express";

import { createHash } from "node:crypto";

import { prisma } from "../db/prisma.js";

// ============================================================
// SECTION 2: RESOLVE AUTHENTICATED CUSTOMER
// ============================================================

export async function resolveCustomerId(
    req: Request,
): Promise<string | null> {

    // ----------------------------------------------------------
    // SECTION 2.1: READ THE AUTHENTICATION COOKIE
    // ----------------------------------------------------------

    const sessionToken: unknown = req.cookies?.lc_auth;

    // Login creates 32 random bytes encoded as 64 hex characters.
    if (
        typeof sessionToken !== "string" ||
        !/^[a-f0-9]{64}$/.test(sessionToken)
    ) {
        return null;
    }

    // ----------------------------------------------------------
    // SECTION 2.2: HASH THE SESSION TOKEN
    //
    // PostgreSQL stores only the hash, not the raw token.
    // ----------------------------------------------------------

    const tokenHash = createHash("sha256")
        .update(sessionToken)
        .digest("hex");

    // ----------------------------------------------------------
    // SECTION 2.3: LOOK UP THE CUSTOMER SESSION
    // ----------------------------------------------------------

    const session = await prisma.authSession.findUnique({
        where: {
            tokenHash,
        },

        select: {
            userId: true,
            expiresAt: true,
            revokedAt: true,
        },
    });

    // ----------------------------------------------------------
    // SECTION 2.4: CHECK SESSION VALIDITY
    // ----------------------------------------------------------

    if (
        !session ||
        session.expiresAt <= new Date() ||
        session.revokedAt !== null
    ) {
        return null;
    }

    // ----------------------------------------------------------
    // SECTION 2.5: RETURN TRUSTED CUSTOMER ID
    //
    // This ID comes from our verified database session.
    // ----------------------------------------------------------

    return session.userId;
}
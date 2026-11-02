/**
 * ============================================================
 * FILE: backend/src/routes/account.ts
 *
 * PURPOSE:
 * Handle authenticated customer account operations.
 *
 * CURRENT ENDPOINT:
 * GET /api/account/addresses
 *
 * FUTURE ENDPOINTS:
 * POST   /api/account/addresses
 * PATCH  /api/account/addresses/:id
 * DELETE /api/account/addresses/:id
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { Router } from "express";

import { prisma } from "../db/prisma.js";

import { resolveCustomerId } from "../auth/customerSession.js";

// ============================================================
// SECTION 2: CREATE ACCOUNT ROUTER
// ============================================================

const router = Router();

// ============================================================
// SECTION 3: GET CUSTOMER ADDRESSES
//
// METHOD: GET
// URL: /api/account/addresses
//
// PURPOSE:
// Retrieve only addresses owned by the signed-in customer.
// ============================================================

router.get("/addresses", async (req, res) => {

    // SECTION 3.1: PREVENT PRIVATE DATA FROM BEING CACHED
    res.set("Cache-Control", "no-store");

    try {

        // --------------------------------------------------------
        // SECTION 3.2: IDENTIFY THE SIGNED-IN CUSTOMER
        // --------------------------------------------------------

        const userId = await resolveCustomerId(req);

        if (!userId) {
            res.status(401).json({
                error: "Authentication required.",
            });

            return;
        }

        // --------------------------------------------------------
        // SECTION 3.3: GET CUSTOMER'S SAVED ADDRESSES
        //
        // CRITICAL SECURITY RULE:
        // Always filter using the authenticated session's userId.
        // --------------------------------------------------------

        const addresses = await prisma.customerAddress.findMany({
            where: {
                userId,
            },

            orderBy: {
                createdAt: "desc",
            },

            select: {
                id: true,
                label: true,
                recipientName: true,
                phone: true,
                line1: true,
                line2: true,
                city: true,
                region: true,
                postalCode: true,
                countryCode: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        // --------------------------------------------------------
        // SECTION 3.4: RETURN ADDRESSES
        //
        // A new customer will receive an empty array.
        // --------------------------------------------------------

        res.status(200).json({
            addresses,
        });

    } catch (error) {

        // --------------------------------------------------------
        // SECTION 3.5: HANDLE UNEXPECTED ERRORS
        // --------------------------------------------------------

        console.error("Unable to retrieve customer addresses:", error);

        res.status(500).json({
            error: "Unable to retrieve saved addresses.",
        });
    }
});


/**
 * ============================================================
 * SECTION 4: ADDRESS INPUT VALIDATION HELPERS
 *
 * PURPOSE:
 * Reject invalid or excessively long customer input before
 * saving anything to PostgreSQL.
 * ============================================================
 */

// Required fields must contain non-empty text.
function isRequiredText(
    value: unknown,
    maxLength: number,
): value is string {
    return (
        typeof value === "string" &&
        value.trim().length > 0 &&
        value.trim().length <= maxLength
    );
}

// Optional fields may be absent, null, or valid text.
function isOptionalText(
    value: unknown,
    maxLength: number,
): value is string | null | undefined {
    return (
        value === undefined ||
        value === null ||
        (typeof value === "string" &&
            value.trim().length <= maxLength)
    );
}

// ============================================================
// SECTION 5: CREATE CUSTOMER ADDRESS
//
// METHOD: POST
// URL: /api/account/addresses
//
// SECURITY:
// - Require an approved request origin.
// - Require an authenticated customer.
// - Validate every address field.
// - Obtain userId from the verified session.
// ============================================================

router.post("/addresses", async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
        // --------------------------------------------------------
        // SECTION 5.1: CHECK REQUEST ORIGIN
        //
        // Prevent other websites from submitting address changes
        // using the customer's browser session.
        // --------------------------------------------------------

        const allowedOrigin =
            process.env.STOREFRONT_ORIGIN ??
            (process.env.NODE_ENV === "production"
                ? undefined
                : "http://localhost:5173");

        if (!allowedOrigin || req.get("origin") !== allowedOrigin) {
            res.status(403).json({
                error: "Origin not allowed.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 5.2: REQUIRE JSON
        // --------------------------------------------------------

        if (!req.is("application/json")) {
            res.status(415).json({
                error: "JSON request required.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 5.3: AUTHENTICATE THE CUSTOMER
        // --------------------------------------------------------

        const userId = await resolveCustomerId(req);

        if (!userId) {
            res.status(401).json({
                error: "Authentication required.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 5.4: VALIDATE REQUEST BODY
        // --------------------------------------------------------

        const body: unknown = req.body;

        if (
            typeof body !== "object" ||
            body === null ||
            Array.isArray(body)
        ) {
            res.status(400).json({
                error: "Invalid address data.",
            });
            return;
        }

        const data = body as Record<string, unknown>;

        const {
            label,
            recipientName,
            phone,
            line1,
            line2,
            city,
            region,
            postalCode,
            countryCode,
        } = data;

        // --------------------------------------------------------
        // SECTION 5.5: CHECK REQUIRED ADDRESS FIELDS
        // --------------------------------------------------------

        if (
            !isRequiredText(recipientName, 120) ||
            !isRequiredText(line1, 200) ||
            !isRequiredText(city, 100) ||
            !isRequiredText(postalCode, 32)
        ) {
            res.status(400).json({
                error: "Missing or invalid required address fields.",
            });
            return;
        }

        // Country codes use two letters, e.g. IN, GB, US.
        if (
            typeof countryCode !== "string" ||
            !/^[A-Za-z]{2}$/.test(countryCode.trim())
        ) {
            res.status(400).json({
                error: "A valid two-letter country code is required.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 5.6: CHECK OPTIONAL ADDRESS FIELDS
        // --------------------------------------------------------

        if (
            !isOptionalText(label, 60) ||
            !isOptionalText(phone, 40) ||
            !isOptionalText(line2, 200) ||
            !isOptionalText(region, 100)
        ) {
            res.status(400).json({
                error: "Invalid optional address fields.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 5.7: SAVE ADDRESS TO POSTGRESQL
        //
        // IMPORTANT:
        // The owner is identified by the authenticated session.
        // Never accept a userId from the request body.
        // --------------------------------------------------------

        const address = await prisma.customerAddress.create({
            data: {
                userId,

                label:
                    typeof label === "string"
                        ? label.trim() || null
                        : null,

                recipientName: recipientName.trim(),

                phone:
                    typeof phone === "string"
                        ? phone.trim() || null
                        : null,

                line1: line1.trim(),

                line2:
                    typeof line2 === "string"
                        ? line2.trim() || null
                        : null,

                city: city.trim(),

                region:
                    typeof region === "string"
                        ? region.trim() || null
                        : null,

                postalCode: postalCode.trim(),

                countryCode: countryCode.trim().toUpperCase(),
            },

            // Return only the fields needed by the storefront.
            select: {
                id: true,
                label: true,
                recipientName: true,
                phone: true,
                line1: true,
                line2: true,
                city: true,
                region: true,
                postalCode: true,
                countryCode: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        // --------------------------------------------------------
        // SECTION 5.8: RETURN CREATED ADDRESS
        //
        // HTTP 201 = A new resource was successfully created.
        // --------------------------------------------------------

        res.status(201).json({
            message: "Address saved successfully.",
            address,
        });

    } catch (error) {
        // --------------------------------------------------------
        // SECTION 5.9: HANDLE UNEXPECTED ERRORS
        // --------------------------------------------------------

        console.error("Unable to save customer address:", error);

        res.status(500).json({
            error: "Unable to save delivery address.",
        });
    }
});


/**
 * ============================================================
 * SECTION 6: UPDATE CUSTOMER ADDRESS
 *
 * METHOD: PATCH
 * URL: /api/account/addresses/:id
 *
 * PURPOSE:
 * Update selected fields of an existing saved address.
 *
 * SECURITY:
 * - Require an approved request origin.
 * - Verify the customer's authentication session.
 * - Validate all supplied address fields.
 * - Update only an address owned by that customer.
 * ============================================================
 */

router.patch("/addresses/:id", async (req, res) => {
    // SECTION 6.1: PREVENT CACHING PRIVATE DATA
    res.set("Cache-Control", "no-store");

    try {
        // ========================================================
        // SECTION 6.2: CHECK REQUEST ORIGIN
        // ========================================================

        const allowedOrigin =
            process.env.STOREFRONT_ORIGIN ??
            (process.env.NODE_ENV === "production"
                ? undefined
                : "http://localhost:5173");

        if (!allowedOrigin || req.get("origin") !== allowedOrigin) {
            res.status(403).json({
                error: "Origin not allowed.",
            });
            return;
        }

        // ========================================================
        // SECTION 6.3: REQUIRE JSON
        // ========================================================

        if (!req.is("application/json")) {
            res.status(415).json({
                error: "JSON request required.",
            });
            return;
        }

        // ========================================================
        // SECTION 6.4: AUTHENTICATE THE CUSTOMER
        // ========================================================

        const userId = await resolveCustomerId(req);

        if (!userId) {
            res.status(401).json({
                error: "Authentication required.",
            });
            return;
        }

        // ========================================================
        // SECTION 6.5: VALIDATE ADDRESS ID
        // ========================================================

        const addressId = req.params.id;

        if (
            typeof addressId !== "string" ||
            addressId.length === 0 ||
            addressId.length > 128
        ) {
            res.status(400).json({
                error: "Invalid address ID.",
            });
            return;
        }

        // ========================================================
        // SECTION 6.6: VALIDATE REQUEST BODY
        // ========================================================

        const body: unknown = req.body;

        if (
            typeof body !== "object" ||
            body === null ||
            Array.isArray(body)
        ) {
            res.status(400).json({
                error: "Invalid address data.",
            });
            return;
        }

        const data = body as Record<string, unknown>;

        // Only these address fields may be edited.
        const allowedFields = new Set([
            "label",
            "recipientName",
            "phone",
            "line1",
            "line2",
            "city",
            "region",
            "postalCode",
            "countryCode",
        ]);

        const suppliedFields = Object.keys(data);

        if (
            suppliedFields.length === 0 ||
            suppliedFields.some((field) => !allowedFields.has(field))
        ) {
            res.status(400).json({
                error: "No valid address updates supplied.",
            });
            return;
        }

        // ========================================================
        // SECTION 6.7: VALIDATE REQUIRED TEXT FIELDS
        //
        // PATCH only validates fields included in the request.
        // ========================================================

        const requiredRules = [
            { field: "recipientName", maxLength: 120 },
            { field: "line1", maxLength: 200 },
            { field: "city", maxLength: 100 },
            { field: "postalCode", maxLength: 32 },
        ];

        for (const rule of requiredRules) {
            if (
                Object.prototype.hasOwnProperty.call(data, rule.field) &&
                !isRequiredText(data[rule.field], rule.maxLength)
            ) {
                res.status(400).json({
                    error: `Invalid field: ${rule.field}.`,
                });
                return;
            }
        }

        // ========================================================
        // SECTION 6.8: VALIDATE OPTIONAL TEXT FIELDS
        // ========================================================

        const optionalRules = [
            { field: "label", maxLength: 60 },
            { field: "phone", maxLength: 40 },
            { field: "line2", maxLength: 200 },
            { field: "region", maxLength: 100 },
        ];

        for (const rule of optionalRules) {
            if (
                Object.prototype.hasOwnProperty.call(data, rule.field) &&
                !isOptionalText(data[rule.field], rule.maxLength)
            ) {
                res.status(400).json({
                    error: `Invalid field: ${rule.field}.`,
                });
                return;
            }
        }

        // Validate country code when provided.
        if (
            Object.prototype.hasOwnProperty.call(data, "countryCode") &&
            (
                typeof data.countryCode !== "string" ||
                !/^[A-Za-z]{2}$/.test(data.countryCode.trim())
            )
        ) {
            res.status(400).json({
                error: "Invalid country code.",
            });
            return;
        }

        // ========================================================
        // SECTION 6.9: PREPARE VALIDATED DATABASE UPDATES
        //
        // Only supplied fields are updated.
        // All other address fields remain unchanged.
        // ========================================================

        const updates: {
            label?: string | null;
            recipientName?: string;
            phone?: string | null;
            line1?: string;
            line2?: string | null;
            city?: string;
            region?: string | null;
            postalCode?: string;
            countryCode?: string;
        } = {};

        // Update required fields when supplied.
        for (const field of [
            "recipientName",
            "line1",
            "city",
            "postalCode",
        ] as const) {
            if (Object.prototype.hasOwnProperty.call(data, field)) {
                updates[field] = (data[field] as string).trim();
            }
        }

        // Update optional fields when supplied.
        for (const field of [
            "label",
            "phone",
            "line2",
            "region",
        ] as const) {
            if (Object.prototype.hasOwnProperty.call(data, field)) {
                const value = data[field];

                updates[field] =
                    typeof value === "string"
                        ? value.trim() || null
                        : null;
            }
        }

        if (Object.prototype.hasOwnProperty.call(data, "countryCode")) {
            updates.countryCode =
                (data.countryCode as string).trim().toUpperCase();
        }

        // ========================================================
        // SECTION 6.10: UPDATE ONLY THE CUSTOMER'S OWN ADDRESS
        //
        // CRITICAL:
        // Both addressId AND authenticated userId must match.
        //
        // A different customer cannot update this record,
        // even if they know its address ID.
        // ========================================================

        const result = await prisma.customerAddress.updateMany({
            where: {
                id: addressId,
                userId,
            },

            data: updates,
        });

        // No matching owned address was found.
        if (result.count === 0) {
            res.status(404).json({
                error: "Address not found.",
            });
            return;
        }

        // ========================================================
        // SECTION 6.11: RETRIEVE THE UPDATED ADDRESS
        // ========================================================

        const address = await prisma.customerAddress.findFirst({
            where: {
                id: addressId,
                userId,
            },

            select: {
                id: true,
                label: true,
                recipientName: true,
                phone: true,
                line1: true,
                line2: true,
                city: true,
                region: true,
                postalCode: true,
                countryCode: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        if (!address) {
            res.status(404).json({
                error: "Address not found.",
            });
            return;
        }

        // ========================================================
        // SECTION 6.12: RETURN THE UPDATED ADDRESS
        // ========================================================

        res.status(200).json({
            message: "Address updated successfully.",
            address,
        });

    } catch (error) {
        // ========================================================
        // SECTION 6.13: HANDLE UNEXPECTED ERRORS
        // ========================================================

        console.error("Unable to update customer address:", error);

        res.status(500).json({
            error: "Unable to update delivery address.",
        });
    }
});


/**
 * ============================================================
 * SECTION 7: DELETE CUSTOMER ADDRESS
 *
 * METHOD: DELETE
 * URL: /api/account/addresses/:id
 *
 * PURPOSE:
 * Permanently remove a saved delivery address.
 *
 * SECURITY:
 * - Validate request origin.
 * - Verify the customer's login session.
 * - Delete only an address owned by that customer.
 * - Return 404 for missing or unowned addresses.
 * ============================================================
 */

router.delete("/addresses/:id", async (req, res) => {

    // ==========================================================
    // SECTION 7.1: PREVENT CACHING
    // ==========================================================

    res.set("Cache-Control", "no-store");

    try {

        // ========================================================
        // SECTION 7.2: VERIFY REQUEST ORIGIN
        //
        // Prevent another website from causing a customer's
        // browser to delete their saved address.
        // ========================================================

        const allowedOrigin =
            process.env.STOREFRONT_ORIGIN ??
            (process.env.NODE_ENV === "production"
                ? undefined
                : "http://localhost:5173");

        if (!allowedOrigin || req.get("origin") !== allowedOrigin) {
            res.status(403).json({
                error: "Origin not allowed.",
            });
            return;
        }

        // ========================================================
        // SECTION 7.3: AUTHENTICATE CUSTOMER
        //
        // The userId is obtained from the verified session.
        // ========================================================

        const userId = await resolveCustomerId(req);

        if (!userId) {
            res.status(401).json({
                error: "Authentication required.",
            });
            return;
        }

        // ========================================================
        // SECTION 7.4: VALIDATE ADDRESS ID
        // ========================================================

        const addressId = req.params.id;

        if (
            typeof addressId !== "string" ||
            addressId.length === 0 ||
            addressId.length > 128
        ) {
            res.status(400).json({
                error: "Invalid address ID.",
            });
            return;
        }

        // ========================================================
        // SECTION 7.5: DELETE ONLY THE CUSTOMER'S OWN ADDRESS
        //
        // CRITICAL SECURITY RULE:
        //
        // BOTH conditions must match:
        // 1. The address ID
        // 2. The authenticated customer's userId
        //
        // deleteMany is used so that a missing or unowned
        // address can safely return count = 0.
        // ========================================================

        const result = await prisma.customerAddress.deleteMany({
            where: {
                id: addressId,
                userId,
            },
        });

        // ========================================================
        // SECTION 7.6: HANDLE MISSING OR UNOWNED ADDRESSES
        // ========================================================

        if (result.count === 0) {
            res.status(404).json({
                error: "Address not found.",
            });
            return;
        }

        // ========================================================
        // SECTION 7.7: RETURN SUCCESS
        //
        // HTTP 200 confirms the address was removed.
        // ========================================================

        res.status(200).json({
            message: "Address deleted successfully.",
        });

    } catch (error) {

        // ========================================================
        // SECTION 7.8: HANDLE UNEXPECTED ERRORS
        // ========================================================

        console.error("Unable to delete customer address:", error);

        res.status(500).json({
            error: "Unable to delete delivery address.",
        });
    }
});


/**
 * ============================================================
 * SECTION 8: UPDATE CUSTOMER PROFILE
 *
 * METHOD: PATCH
 * URL: /api/account/profile
 *
 * PURPOSE:
 * Allow an authenticated customer to change their display name.
 *
 * SECURITY:
 * - Validate the request origin.
 * - Verify the existing customer session.
 * - Never accept a userId from the browser.
 * - Permit editing displayName only.
 * - Never return the password hash.
 * ============================================================
 */

router.patch("/profile", async (req, res) => {
    // SECTION 8.1: PREVENT CACHING PERSONAL DATA
    res.set("Cache-Control", "no-store");

    try {
        // ========================================================
        // SECTION 8.2: VERIFY REQUEST ORIGIN
        // ========================================================

        const allowedOrigin =
            process.env.STOREFRONT_ORIGIN ??
            (process.env.NODE_ENV === "production"
                ? undefined
                : "http://localhost:5173");

        if (!allowedOrigin || req.get("origin") !== allowedOrigin) {
            res.status(403).json({
                error: "Origin not allowed.",
            });
            return;
        }

        // ========================================================
        // SECTION 8.3: REQUIRE JSON
        // ========================================================

        if (!req.is("application/json")) {
            res.status(415).json({
                error: "JSON request required.",
            });
            return;
        }

        // ========================================================
        // SECTION 8.4: AUTHENTICATE CUSTOMER
        //
        // The user ID comes from our verified session.
        // ========================================================

        const userId = await resolveCustomerId(req);

        if (!userId) {
            res.status(401).json({
                error: "Authentication required.",
            });
            return;
        }

        // ========================================================
        // SECTION 8.5: VALIDATE REQUEST BODY
        // ========================================================

        const body: unknown = req.body;

        if (
            typeof body !== "object" ||
            body === null ||
            Array.isArray(body)
        ) {
            res.status(400).json({
                error: "Invalid profile data.",
            });
            return;
        }

        const data = body as Record<string, unknown>;

        // Only the displayName field may be changed here.
        if (
            Object.keys(data).length !== 1 ||
            !Object.prototype.hasOwnProperty.call(data, "displayName")
        ) {
            res.status(400).json({
                error: "Only displayName can be updated.",
            });
            return;
        }

        // ========================================================
        // SECTION 8.6: VALIDATE DISPLAY NAME
        // ========================================================

        if (typeof data.displayName !== "string") {
            res.status(400).json({
                error: "A valid display name is required.",
            });
            return;
        }

        const normalizedName = data.displayName.trim();

        if (
            normalizedName.length < 1 ||
            normalizedName.length > 80
        ) {
            res.status(400).json({
                error: "Display name must contain 1 to 80 characters.",
            });
            return;
        }

        // ========================================================
        // SECTION 8.7: UPDATE CUSTOMER IN POSTGRESQL
        //
        // Only update the customer identified by the session.
        // ========================================================

        const user = await prisma.user.update({
            where: {
                id: userId,
            },

            data: {
                displayName: normalizedName,
            },

            // Never return passwordHash or session information.
            select: {
                id: true,
                email: true,
                displayName: true,
            },
        });

        // ========================================================
        // SECTION 8.8: RETURN UPDATED PROFILE
        // ========================================================

        res.status(200).json({
            message: "Profile updated successfully.",
            user,
        });

    } catch (error) {
        // ========================================================
        // SECTION 8.9: HANDLE UNEXPECTED ERRORS
        // ========================================================

        console.error("Customer profile update failed:", error);

        res.status(500).json({
            error: "Unable to update customer profile.",
        });
    }
});





// ============================================================
// SECTION 4: EXPORT ACCOUNT ROUTER
// ============================================================

export default router;
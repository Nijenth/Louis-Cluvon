/**
 * ============================================================
 * FILE: backend/src/routes/auth.ts
 *
 * PURPOSE:
 * Handle customer account registration and authentication.
 *
 * SECURITY:
 * - Validate incoming customer data.
 * - Never store plaintext passwords.
 * - Never return password hashes to clients.
 * - Limit repeated registration requests.
 *
 * CURRENT MILESTONE:
 * POST /api/auth/register
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import * as argon2 from "argon2";
// ============================================================
// SECTION: AUTHENTICATION TOKEN SECURITY
//
// Generate random tokens and store only their SHA-256 hashes.
// ============================================================

import { createHash, randomBytes } from "node:crypto";

// Reuse our existing PostgreSQL connection.
import { prisma } from "../db/prisma.js";

// ============================================================
// SECTION 2: CREATE AUTHENTICATION ROUTER
// ============================================================

const router = Router();

// ============================================================
// SECTION 3: REGISTRATION RATE LIMIT
//
// PURPOSE:
// Restrict repeated registration requests from one IP.
//
// This is an initial development safeguard.
// Production deployments require appropriate proxy settings
// and potentially a shared rate-limit store.
// ============================================================

const registerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: "Too many registration attempts. Please try later.",
    },
});

// ============================================================
// SECTION 4: REGISTER CUSTOMER
//
// METHOD: POST
// URL: /api/auth/register
//
// EXPECTED JSON:
// {
//   "email": "customer@example.com",
//   "password": "A-strong-password",
//   "displayName": "Customer"
// }
// ============================================================

router.post("/register", registerLimiter, async (req, res) => {
    try {
        // --------------------------------------------------------
        // SECTION 4.1: VALIDATE THE REQUEST BODY
        // --------------------------------------------------------

        const body: unknown = req.body;

        if (
            typeof body !== "object" ||
            body === null ||
            Array.isArray(body)
        ) {
            res.status(400).json({
                error: "Invalid registration data.",
            });
            return;
        }

        const data = body as Record<string, unknown>;

        const { email, password, displayName } = data;

        // --------------------------------------------------------
        // SECTION 4.2: VALIDATE AND NORMALIZE EMAIL
        // --------------------------------------------------------

        if (typeof email !== "string") {
            res.status(400).json({
                error: "A valid email address is required.",
            });
            return;
        }

        const normalizedEmail = email.trim().toLowerCase();

        if (
            normalizedEmail.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
        ) {
            res.status(400).json({
                error: "A valid email address is required.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 4.3: VALIDATE PASSWORD
        // --------------------------------------------------------

        if (
            typeof password !== "string" ||
            password.length < 12 ||
            password.length > 128
        ) {
            res.status(400).json({
                error: "Password must contain 12 to 128 characters.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 4.4: VALIDATE OPTIONAL DISPLAY NAME
        // --------------------------------------------------------

        if (
            displayName !== undefined &&
            displayName !== null &&
            typeof displayName !== "string"
        ) {
            res.status(400).json({
                error: "Invalid display name.",
            });
            return;
        }

        const normalizedName =
            typeof displayName === "string"
                ? displayName.trim()
                : "";

        if (normalizedName.length > 80) {
            res.status(400).json({
                error: "Display name is too long.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 4.5: HASH THE CUSTOMER PASSWORD
        //
        // Argon2id transforms the original password into a
        // password hash before anything is stored in PostgreSQL.
        // --------------------------------------------------------

        const passwordHash = await argon2.hash(password, {
            type: argon2.argon2id,
        });

        // --------------------------------------------------------
        // SECTION 4.6: CREATE CUSTOMER IN POSTGRESQL
        //
        // The unique email constraint also prevents concurrent
        // requests from creating duplicate accounts.
        // --------------------------------------------------------

        const customer = await prisma.user.create({
            data: {
                email: normalizedEmail,
                passwordHash,
                displayName: normalizedName || null,
            },
            select: {
                id: true,
                email: true,
                displayName: true,
                createdAt: true,
            },
        });

        // --------------------------------------------------------
        // SECTION 4.7: RETURN SAFE CUSTOMER INFORMATION
        //
        // Never send passwordHash to the browser.
        // --------------------------------------------------------

        res.status(201).json({
            message: "Customer account created successfully.",
            user: customer,
        });
    } catch (error: unknown) {
        // --------------------------------------------------------
        // SECTION 4.8: HANDLE DUPLICATE EMAILS
        //
        // Prisma uses error code P2002 for unique constraint
        // violations.
        // --------------------------------------------------------

        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "P2002"
        ) {
            res.status(409).json({
                error: "Unable to register with this email.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 4.9: HANDLE UNEXPECTED SERVER ERRORS
        //
        // Never expose internal database errors to customers.
        // --------------------------------------------------------

        console.error("Customer registration failed:", error);

        res.status(500).json({
            error: "Unable to create customer account.",
        });
    }
});

// ============================================================
// SECTION 6: CUSTOMER LOGIN
//
// METHOD: POST
// URL: /api/auth/login
//
// PURPOSE:
// 1. Validate the login request.
// 2. Find the customer by email.
// 3. Verify their Argon2id password hash.
// 4. Create a secure database-backed login session.
// 5. Return an HttpOnly authentication cookie.
// ============================================================

// SECTION 6.1: LOGIN RATE LIMIT
// Restrict repeated login attempts from the same IP.
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: "Too many login attempts. Please try again later.",
    },
});

// SECTION 6.2: LOGIN ENDPOINT
router.post("/login", loginLimiter, async (req, res) => {
    try {
        // --------------------------------------------------------
        // SECTION 6.3: CHECK REQUEST ORIGIN
        //
        // Prevent another website from silently logging a
        // visitor into an account they did not choose.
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
        // SECTION 6.4: VALIDATE REQUEST FORMAT
        // --------------------------------------------------------

        if (!req.is("application/json")) {
            res.status(415).json({
                error: "JSON request required.",
            });
            return;
        }

        const body: unknown = req.body;

        if (
            typeof body !== "object" ||
            body === null ||
            Array.isArray(body)
        ) {
            res.status(400).json({
                error: "Invalid login request.",
            });
            return;
        }

        const data = body as Record<string, unknown>;
        const { email, password } = data;

        if (
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            res.status(400).json({
                error: "Email and password are required.",
            });
            return;
        }

        // Normalize email consistently with registration.
        const normalizedEmail = email.trim().toLowerCase();

        if (
            normalizedEmail.length === 0 ||
            normalizedEmail.length > 254 ||
            password.length === 0 ||
            password.length > 128
        ) {
            res.status(400).json({
                error: "Invalid login credentials.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 6.5: FIND CUSTOMER
        //
        // Retrieve only the fields needed for authentication.
        // --------------------------------------------------------

        const customer = await prisma.user.findUnique({
            where: {
                email: normalizedEmail,
            },
            select: {
                id: true,
                email: true,
                displayName: true,
                passwordHash: true,
            },
        });

        // --------------------------------------------------------
        // SECTION 6.6: VERIFY PASSWORD
        //
        // Never compare the original password directly with
        // the database hash.
        //
        // Use the same response for unknown emails and
        // incorrect passwords.
        // --------------------------------------------------------

        if (!customer) {
            res.status(401).json({
                error: "Invalid email or password.",
            });
            return;
        }

        const passwordMatches = await argon2.verify(
            customer.passwordHash,
            password,
        );

        if (!passwordMatches) {
            res.status(401).json({
                error: "Invalid email or password.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 6.7: CREATE A SECRET SESSION TOKEN
        //
        // 32 random bytes = 256 bits of randomness.
        //
        // The browser gets the original secret.
        // PostgreSQL stores only its SHA-256 hash.
        // --------------------------------------------------------

        const sessionToken = randomBytes(32).toString("hex");

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        // --------------------------------------------------------
        // SECTION 6.8: SET SESSION EXPIRATION
        //
        // Initial policy: expire sessions after seven days.
        // --------------------------------------------------------

        const sessionDurationMs = 7 * 24 * 60 * 60 * 1000;

        const expiresAt = new Date(
            Date.now() + sessionDurationMs,
        );

        // --------------------------------------------------------
        // SECTION 6.9: STORE LOGIN SESSION
        // --------------------------------------------------------

        await prisma.authSession.create({
            data: {
                userId: customer.id,
                tokenHash,
                expiresAt,
            },
        });

        // --------------------------------------------------------
        // SECTION 6.10: SET PROTECTED COOKIE
        //
        // path="/api" allows future authenticated account
        // and order endpoints to receive the same cookie.
        // --------------------------------------------------------

        res.cookie("lc_auth", sessionToken, {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            path: "/api",
            maxAge: sessionDurationMs,
        });

        // --------------------------------------------------------
        // SECTION 6.11: RETURN SAFE CUSTOMER INFORMATION
        //
        // Never return the password hash or session token.
        // --------------------------------------------------------

        res.status(200).json({
            message: "Login successful.",
            user: {
                id: customer.id,
                email: customer.email,
                displayName: customer.displayName,
            },
        });
    } catch (error) {
        // --------------------------------------------------------
        // SECTION 6.12: HANDLE UNEXPECTED ERRORS
        // --------------------------------------------------------

        console.error("Customer login failed:", error);

        res.status(500).json({
            error: "Unable to complete login.",
        });
    }
});

// ============================================================
// SECTION 7: VERIFY AUTHENTICATED CUSTOMER
//
// METHOD: GET
// URL: /api/auth/me
//
// PURPOSE:
// Identify a customer using their existing login session.
//
// SECURITY:
// - Never trust a customer ID supplied by the browser.
// - Validate the secret token's format.
// - Find the session using its SHA-256 hash.
// - Reject expired or revoked sessions.
// - Never expose password hashes or session tokens.
// ============================================================

router.get("/me", async (req, res) => {
    // Prevent browsers and intermediaries from caching account data.
    res.set("Cache-Control", "no-store");

    try {
        // --------------------------------------------------------
        // SECTION 7.1: READ AUTHENTICATION COOKIE
        // --------------------------------------------------------

        const sessionToken: unknown = req.cookies?.lc_auth;

        // Login tokens contain 32 random bytes encoded in hex.
        // Therefore, we expect exactly 64 lowercase hex characters.
        if (
            typeof sessionToken !== "string" ||
            !/^[a-f0-9]{64}$/.test(sessionToken)
        ) {
            res.status(401).json({
                error: "Authentication required.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 7.2: HASH THE RECEIVED SESSION TOKEN
        //
        // The database stores hashes, not raw session secrets.
        // --------------------------------------------------------

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        // --------------------------------------------------------
        // SECTION 7.3: FIND SESSION AND ITS CUSTOMER
        //
        // Prisma follows the AuthSession -> User relationship.
        // --------------------------------------------------------

        const session = await prisma.authSession.findUnique({
            where: {
                tokenHash,
            },
            select: {
                expiresAt: true,
                revokedAt: true,

                user: {
                    select: {
                        id: true,
                        email: true,
                        displayName: true,
                    },
                },
            },
        });

        // --------------------------------------------------------
        // SECTION 7.4: VERIFY SESSION IS STILL ACTIVE
        // --------------------------------------------------------

        if (
            !session ||
            session.expiresAt <= new Date() ||
            session.revokedAt !== null
        ) {
            res.status(401).json({
                error: "Invalid or expired session.",
            });
            return;
        }

        // --------------------------------------------------------
        // SECTION 7.5: RETURN AUTHENTICATED CUSTOMER
        //
        // Never return session secrets or password hashes.
        // --------------------------------------------------------

        res.status(200).json({
            authenticated: true,
            user: session.user,
        });

    } catch (error) {
        // --------------------------------------------------------
        // SECTION 7.6: HANDLE UNEXPECTED ERRORS
        // --------------------------------------------------------

        console.error("Session verification failed:", error);

        res.status(500).json({
            error: "Unable to verify authentication.",
        });
    }
});

// ============================================================
// SECTION 8: CUSTOMER LOGOUT
//
// METHOD: POST
// URL: /api/auth/logout
//
// PURPOSE:
// 1. Validate the request origin.
// 2. Identify the current authentication session.
// 3. Revoke the session in PostgreSQL.
// 4. Clear the authentication cookie.
// ============================================================

router.post("/logout", async (req, res) => {
    // SECTION 8.1: PREVENT CACHING
    res.set("Cache-Control", "no-store");

    try {
        // ========================================================
        // SECTION 8.2: CHECK REQUEST ORIGIN
        //
        // Logout changes authentication state, so unexpected
        // cross-origin requests must be rejected.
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
        // SECTION 8.3: READ THE SESSION COOKIE
        // ========================================================

        const sessionToken: unknown = req.cookies?.lc_auth;

        // ========================================================
        // SECTION 8.4: REVOKE THE DATABASE SESSION
        //
        // Hash the token before searching PostgreSQL.
        // Never store or log the raw session secret.
        // ========================================================

        if (
            typeof sessionToken === "string" &&
            /^[a-f0-9]{64}$/.test(sessionToken)
        ) {
            const tokenHash = createHash("sha256")
                .update(sessionToken)
                .digest("hex");

            // Mark the matching session as revoked.
            // updateMany safely handles missing or already revoked
            // sessions without throwing a record-not-found error.
            await prisma.authSession.updateMany({
                where: {
                    tokenHash,
                    revokedAt: null,
                },
                data: {
                    revokedAt: new Date(),
                },
            });
        }

        // ========================================================
        // SECTION 8.5: CLEAR THE AUTHENTICATION COOKIE
        //
        // The cookie path must match the login cookie path.
        // ========================================================

        res.clearCookie("lc_auth", {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            path: "/api",
        });

        // ========================================================
        // SECTION 8.6: RETURN LOGOUT CONFIRMATION
        //
        // Logout is also successful if the cookie is already
        // missing or the session has already been revoked.
        // ========================================================

        res.status(200).json({
            message: "Logged out successfully.",
        });

    } catch (error) {
        // SECTION 8.7: HANDLE UNEXPECTED ERRORS
        console.error("Customer logout failed:", error);

        res.status(500).json({
            error: "Unable to complete logout.",
        });
    }
});

// ============================================================
// SECTION 5: EXPORT ROUTER
// ============================================================

export default router;
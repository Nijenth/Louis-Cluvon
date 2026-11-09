/**
 * ============================================================
 * FILE: frontend/src/pages/LoginPage.tsx
 *
 * PURPOSE:
 * Allow existing Louis Cluvon customers to sign in.
 *
 * SECURITY:
 * - Passwords are sent directly to our authentication API.
 * - React never stores authentication tokens.
 * - Express manages the HttpOnly session cookie.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router";

import {
    loginUser,
    type AuthUser,
} from "../api/auth";

import "./LoginPage.css";

// SECTION: SHARED AUTHENTICATION STATE
import { useAuth } from "../auth/AuthContext";

// SECTION: GUEST SHOPPING BAG MERGE
import { mergeGuestCart } from "../api/cart";
import { usePageTitle } from "../utils/usePageTitle";

// ============================================================
// SECTION 2: CUSTOMER LOGIN COMPONENT
// ============================================================

export default function LoginPage() {
  usePageTitle("Sign In");

    // SECTION 2.1: FORM STATE
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    // Update the shared authentication state after login.
    const { user, isLoading, refreshAuth } = useAuth();

    // SECTION 2.2: REQUEST STATE
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // SECTION: CART MERGE WARNING
    // Login can succeed even if transferring guest items fails.
    const [cartMergeWarning, setCartMergeWarning] =
        useState<string | null>(null);

    // SECTION 2.3: AUTHENTICATED CUSTOMER
    const [customer, setCustomer] = useState<AuthUser | null>(
        null,
    );

    // ==========================================================
    // SECTION 3: HANDLE CUSTOMER LOGIN
    //
    // PURPOSE:
    // Send credentials to Express and display the result.
    // ==========================================================

    async function handleLogin(event: FormEvent<HTMLFormElement>) {

        // Prevent the browser's default form submission.
        event.preventDefault();

        // Prevent duplicate requests.
        if (isSubmitting) return;

        setIsSubmitting(true);
        setError(null);

        try {
            // Express verifies the password and creates a session.
            const response = await loginUser({
                email: email.trim(),
                password,
            });


            // ==================================================
            // SECTION 3.1: MERGE GUEST ITEMS AFTER LOGIN
            //
            // The login request has succeeded at this point.
            // The browser now has its authenticated cookie.
            //
            // Attempt merging before refreshing AuthProvider,
            // so CartProvider fetches the merged customer cart.
            // ==================================================

            setCartMergeWarning(null);

            try {
                await mergeGuestCart();
            } catch (mergeError) {

                // IMPORTANT:
                // A merge failure must not be reported as a
                // login failure. The customer is authenticated.
                setCartMergeWarning(
                    mergeError instanceof Error
                        ? mergeError.message
                        : "Your guest shopping bag could not be merged.",
                );
            }

            // ==================================================
            // SECTION 3.2: REFRESH SHARED AUTHENTICATION
            //
            // AuthProvider updates the current customer.
            // CartProvider reacts to the new customer ID and
            // requests the correct shopping-bag count.
            // ==================================================

            await refreshAuth();

            // SECTION 3.3: DISPLAY LOGIN SUCCESS
            setCustomer(response.user);

            // SECTION 3.4: CLEAR PASSWORD FROM REACT STATE
            setPassword("");


        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to sign in. Please try again.",
            );

        } finally {
            setIsSubmitting(false);
        }
    }

    // ==========================================================
    // SECTION 4: RENDER LOGIN PAGE
    // ==========================================================

    // Someone already signed in who opens this page goes to their
    // account instead. Not while this form is signing in, or after,
    // so the "Welcome Back" message below still shows.
    if (!isLoading && user && !customer && !isSubmitting) {
        return <Navigate to="/account" replace />;
    }

    return (
        <main className="lc-auth-page">

            <section className="lc-auth-container">

                {/* SECTION 4.1: BRAND INTRODUCTION */}
                <div className="lc-auth-intro">
                    <p className="lc-auth-eyebrow">
                        LOUIS CLUVON
                    </p>

                    <h1>
                        {customer ? "Welcome Back" : "Sign In"}
                    </h1>

                    <p className="lc-auth-description">
                        {customer
                            ? "You are now signed in to your account."
                            : "Enter your details to access your Louis Cluvon account."}
                    </p>
                </div>

                {/* ==================================================
            SECTION 4.2: SUCCESSFUL LOGIN
            ================================================== */}

                {customer ? (

                    <div className="lc-auth-success" role="status">

                        {/* SECTION: DISPLAY CART MERGE WARNINGS */}
                        {cartMergeWarning && (
                            <p className="lc-auth-error" role="alert">
                                {cartMergeWarning}
                            </p>
                        )}

                        <p>
                            Signed in as <strong>{customer.email}</strong>
                        </p>

                        <Link
                            to="/collections"
                            className="lc-auth-submit"
                        >
                            Continue Shopping
                        </Link>

                    </div>

                ) : (

                    /* ================================================
                       SECTION 4.3: LOGIN FORM
                       ================================================ */

                    <form onSubmit={handleLogin}>

                        {/* EMAIL FIELD */}
                        <div className="lc-auth-field">

                            <label htmlFor="lc-login-email">
                                Email Address
                            </label>

                            <input
                                id="lc-login-email"
                                type="email"
                                name="email"
                                value={email}
                                onChange={(event) =>
                                    setEmail(event.target.value)
                                }
                                autoComplete="username"
                                placeholder="Enter your email"
                                required
                                maxLength={254}
                                disabled={isSubmitting}
                            />

                        </div>

                        {/* PASSWORD FIELD */}
                        <div className="lc-auth-field">

                            <label htmlFor="lc-login-password">
                                Password
                            </label>

                            <input
                                id="lc-login-password"
                                type="password"
                                name="password"
                                value={password}
                                onChange={(event) =>
                                    setPassword(event.target.value)
                                }
                                autoComplete="current-password"
                                placeholder="Enter your password"
                                required
                                disabled={isSubmitting}
                            />

                        </div>

                        {/* API ERROR MESSAGE */}
                        {error && (
                            <p
                                className="lc-auth-error"
                                role="alert"
                            >
                                {error}
                            </p>
                        )}

                        {/* LOGIN BUTTON */}
                        <button
                            type="submit"
                            className="lc-auth-submit"
                            disabled={isSubmitting}
                        >
                            {isSubmitting
                                ? "Signing In..."
                                : "Sign In"}
                        </button>

                    </form>

                )}

                {/* SECTION: LOGIN AND REGISTRATION NAVIGATION */}
                <div className="lc-auth-footer">
                    {!customer && (
                        <p>
                            New to Louis Cluvon?{" "}
                            <Link to="/register">Create an Account</Link>
                        </p>
                    )}

                    <Link to="/collections">
                        Return to Collection
                    </Link>
                </div>

            </section>

        </main>
    );
}
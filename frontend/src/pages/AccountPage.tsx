/**
 * ============================================================
 * FILE: frontend/src/pages/AccountPage.tsx
 *
 * PURPOSE:
 * Display the authenticated customer's account information
 * and allow them to securely sign out.
 * ============================================================
 */

// SECTION 1: IMPORTS
import { useState } from "react";
import { Link, useNavigate } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { logoutUser } from "../api/auth";

import "./LoginPage.css";

// ============================================================
// SECTION 2: CUSTOMER ACCOUNT COMPONENT
// ============================================================

export default function AccountPage() {
    // Access the current customer from shared React state.
    const { user, isLoading, refreshAuth } = useAuth();

    // Navigate after successful logout.
    const navigate = useNavigate();

    // Track logout requests and errors.
    const [isSigningOut, setIsSigningOut] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // ==========================================================
    // SECTION 3: CUSTOMER LOGOUT
    //
    // Express revokes the session in PostgreSQL
    // and clears the browser's lc_auth cookie.
    // ==========================================================

    async function handleSignOut() {
        if (isSigningOut) return;

        setIsSigningOut(true);
        setError(null);

        try {
            // Revoke the server-side authentication session.
            await logoutUser();

            // Synchronize the shared authentication state.
            await refreshAuth();

            // Return the customer to the login page.
            navigate("/login", { replace: true });
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to sign out.",
            );
        } finally {
            setIsSigningOut(false);
        }
    }

    // ==========================================================
    // SECTION 4: ACCOUNT INTERFACE
    // ==========================================================

    return (
        <main className="lc-auth-page">
            <section className="lc-auth-container">

                {/* SECTION 4.1: PAGE HEADING */}
                <div className="lc-auth-intro">
                    <p className="lc-auth-eyebrow">
                        LOUIS CLUVON
                    </p>

                    <h1>Your Account</h1>

                    <p className="lc-auth-description">
                        Your personal Louis Cluvon experience.
                    </p>
                </div>

                {/* SECTION 4.2: VERIFYING SESSION */}
                {isLoading ? (
                    <p role="status">
                        Checking your account...
                    </p>

                ) : !user ? (

                    /* SECTION 4.3: VISITOR NOT SIGNED IN */
                    <div className="lc-auth-success">
                        <p>Please sign in to access your account.</p>

                        <Link to="/login" className="lc-auth-submit">
                            Sign In
                        </Link>
                    </div>

                ) : (

                    /* SECTION 4.4: AUTHENTICATED CUSTOMER */
                    <div className="lc-auth-success">

                        <p>
                            Welcome,{" "}
                            <strong>{user.displayName ?? "Customer"}</strong>
                        </p>

                        <p>{user.email}</p>

                        <Link
                            to="/collections"
                            className="lc-auth-submit"
                        >
                            Continue Shopping
                        </Link>

                        {/* SECTION: ADDRESS BOOK NAVIGATION */}
                        <Link
                            to="/account/addresses"
                            className="lc-auth-submit"
                        >
                            Manage Addresses
                        </Link>

                        {/* SECTION 4.5: LOGOUT ERRORS */}
                        {error && (
                            <p className="lc-auth-error" role="alert">
                                {error}
                            </p>
                        )}

                        {/* SECTION 4.6: SIGN OUT */}
                        <button
                            type="button"
                            className="lc-auth-submit"
                            onClick={() => void handleSignOut()}
                            disabled={isSigningOut}
                        >
                            {isSigningOut ? "Signing Out..." : "Sign Out"}
                        </button>

                    </div>
                )}
            </section>
        </main>
    );
}
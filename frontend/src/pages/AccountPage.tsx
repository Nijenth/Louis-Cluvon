/**
 * ============================================================
 * FILE: frontend/src/pages/AccountPage.tsx
 *
 * PURPOSE:
 * Display the authenticated customer's account information
 * and allow them to securely sign out.
 * ============================================================
 */

// ============================================================
// SECTION: REACT HOOKS AND FORM TYPES
// ============================================================

import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { useAuth } from "../auth/AuthContext";
// ============================================================
// SECTION: CUSTOMER ACCOUNT API
// ============================================================

import {
    logoutUser,
    updateCustomerProfile,
} from "../api/auth";

import "./LoginPage.css";
import { usePageTitle } from "../utils/usePageTitle";

// ============================================================
// SECTION 2: CUSTOMER ACCOUNT COMPONENT
// ============================================================

export default function AccountPage() {
  usePageTitle("Your Account");
    // Access the current customer from shared React state.
    const { user, isLoading, refreshAuth } = useAuth();

    // ============================================================
    // SECTION: CUSTOMER PROFILE EDITING STATE
    //
    // isEditingProfile: Controls whether the form is visible.
    // profileName: Holds the customer's new display name.
    // isSavingProfile: Prevents repeated submissions.
    // profileError: Displays API and validation errors.
    // ============================================================

    const [isEditingProfile, setIsEditingProfile] =
        useState(false);

    const [profileName, setProfileName] =
        useState("");

    const [isSavingProfile, setIsSavingProfile] =
        useState(false);

    const [profileError, setProfileError] =
        useState<string | null>(null);

    // Navigate after successful logout.
    const navigate = useNavigate();

    // Track logout requests and errors.
    const [isSigningOut, setIsSigningOut] = useState(false);
    const [error, setError] = useState<string | null>(null);


    /**
     * ============================================================
     * SECTION: CUSTOMER PROFILE UPDATE HANDLER
     *
     * PURPOSE:
     * 1. Validate the entered display name.
     * 2. Send the update to the Express API.
     * 3. Refresh the shared authentication state.
     * 4. Close the form after success.
     * ============================================================
     */

    async function handleSaveProfile(
        event: FormEvent<HTMLFormElement>,
    ) {
        // SECTION 1: PREVENT BROWSER FORM RELOAD
        event.preventDefault();

        // SECTION 2: PREVENT DUPLICATE REQUESTS
        if (isSavingProfile) return;

        // SECTION 3: NORMALIZE THE NEW NAME
        const normalizedName = profileName.trim();

        // SECTION 4: VALIDATE INPUT
        if (
            normalizedName.length < 1 ||
            normalizedName.length > 80
        ) {
            setProfileError(
                "Display name must contain 1 to 80 characters.",
            );
            return;
        }

        // SECTION 5: BEGIN SAVE OPERATION
        setIsSavingProfile(true);
        setProfileError(null);

        try {
            // SECTION 6: UPDATE CUSTOMER IN POSTGRESQL
            await updateCustomerProfile(normalizedName);

            // SECTION 7: REFRESH SHARED CUSTOMER STATE
            //
            // This updates the account page and shared header
            // without needing to refresh the browser.
            await refreshAuth();

            // SECTION 8: CLOSE EDIT PROFILE FORM
            setIsEditingProfile(false);

        } catch (requestError: unknown) {
            // SECTION 9: DISPLAY API ERRORS
            setProfileError(
                requestError instanceof Error
                    ? requestError.message
                    : "Unable to update your profile.",
            );

        } finally {
            // SECTION 10: RESTORE SAVE BUTTON
            setIsSavingProfile(false);
        }
    }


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


                        {/* ==========================================================
    SECTION: CUSTOMER PROFILE EDITING INTERFACE
    ========================================================== */}

                        {!isEditingProfile ? (

                            /* SECTION 1: OPEN THE PROFILE FORM */
                            <button
                                type="button"
                                className="lc-profile-edit-trigger"
                                onClick={() => {
                                    // Load the customer's existing display name.
                                    setProfileName(user.displayName ?? "");

                                    // Clear earlier errors before editing.
                                    setProfileError(null);

                                    // Display the editing form.
                                    setIsEditingProfile(true);
                                }}
                            >
                                Edit Profile
                            </button>

                        ) : (

                            /* SECTION 2: EDIT PROFILE FORM */
                            <form
                                className="lc-profile-form"
                                onSubmit={(event) => void handleSaveProfile(event)}
                            >

                                {/* SECTION 2.1: DISPLAY NAME FIELD */}
                                <label
                                    htmlFor="lc-profile-name"
                                    className="lc-profile-label"
                                >
                                    Display Name
                                </label>

                                <input
                                    id="lc-profile-name"
                                    className="lc-profile-input"
                                    type="text"
                                    autoComplete="name"
                                    required
                                    minLength={1}
                                    maxLength={80}
                                    value={profileName}
                                    onChange={(event) => {
                                        setProfileName(event.target.value);
                                    }}
                                />

                                {/* SECTION 2.2: VALIDATION AND API ERRORS */}
                                {profileError && (
                                    <p className="lc-profile-error" role="alert">
                                        {profileError}
                                    </p>
                                )}

                                {/* SECTION 2.3: FORM BUTTONS */}
                                <div className="lc-profile-actions">

                                    <button
                                        type="button"
                                        className="lc-profile-cancel"
                                        disabled={isSavingProfile}
                                        onClick={() => {
                                            setIsEditingProfile(false);
                                            setProfileError(null);
                                        }}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="submit"
                                        className="lc-profile-save"
                                        disabled={isSavingProfile}
                                    >
                                        {isSavingProfile
                                            ? "Saving..."
                                            : "Save Changes"}
                                    </button>

                                </div>

                            </form>
                        )}


                        <Link
                            to="/collections"
                            className="lc-auth-submit"
                        >
                            Continue Shopping
                        </Link>

                        {/* SECTION: ORDER HISTORY NAVIGATION */}
                        <Link
                            to="/account/orders"
                            className="lc-auth-submit"
                        >
                            Your Orders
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
/**
 * ============================================================
 * FILE: frontend/src/components/SiteHeader.tsx
 *
 * PURPOSE:
 * Provide consistent navigation across the Louis Cluvon
 * catalogue, product-detail and shopping-bag pages.
 *
 * The shopping-bag count comes from CartContext, which
 * retrieves cart quantities through our Express API.
 * ============================================================
 */

// SECTION 1: IMPORTS
import { Link } from "react-router";
import { useCart } from "../cart/CartContext";
import "./SiteHeader.css";
// ==========================================================
// SECTION: CUSTOMER AUTHENTICATION STATE
// ==========================================================

import { useAuth } from "../auth/AuthContext";

// ============================================================
// SECTION 2: SITE HEADER COMPONENT
// ============================================================

export default function SiteHeader() {
    // Access the shared shopping-bag count.
    const { itemCount } = useCart();

    // ==========================================================
    // SECTION: CUSTOMER AUTHENTICATION STATE
    // ==========================================================

    const { user, isLoading } = useAuth();

    return (
        <header className="lc-site-header">
            {/* SECTION 3: BRAND LINK */}
            <Link to="/" className="lc-site-brand">
                LOUIS CLUVON
            </Link>

            {/* SECTION 4: SITE NAVIGATION */}
            <nav className="lc-site-nav" aria-label="Main navigation">
                <Link to="/collections">
                    Collections
                </Link>

                {/* ======================================================
    SECTION: CUSTOMER ACCOUNT NAVIGATION

    PURPOSE:
    Show the customer's name when authenticated.
    Otherwise, offer a sign-in link.
    ====================================================== */}

                {isLoading ? (
                    <span className="lc-site-account">
                        Account
                    </span>
                ) : user ? (
                    <Link to="/account" className="lc-site-account">
                        {user.displayName ?? user.email}
                    </Link>
                ) : (
                    <Link to="/login" className="lc-site-account">
                        Sign In
                    </Link>
                )}

                {/* SECTION 5: SHOPPING BAG LINK */}
                <Link to="/bag" className="lc-site-bag">
                    Bag
                    {itemCount !== null && (
                        <span className="lc-site-bag-count">
                            ({itemCount})
                        </span>
                    )}
                </Link>
            </nav>
        </header>
    );
}
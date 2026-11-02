/**
 * ============================================================
 * FILE: frontend/src/auth/AuthProvider.tsx
 *
 * PURPOSE:
 * Maintain customer authentication state throughout
 * the Louis Cluvon React application.
 *
 * SECURITY:
 * - Customer identity comes from Express.
 * - Authentication cookies remain HttpOnly.
 * - No password or session token is stored in React.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import {
    useCallback,
    useEffect,
    useState,
    type ReactNode,
} from "react";

import { getCurrentUser, type AuthUser } from "../api/auth";
import { AuthContext } from "./AuthContext";

// ============================================================
// SECTION 2: PROVIDER PROPS
// ============================================================

type AuthProviderProps = {
    children: ReactNode;
};

// ============================================================
// SECTION 3: AUTHENTICATION PROVIDER
// ============================================================

export function AuthProvider({ children }: AuthProviderProps) {

    // SECTION 3.1: CURRENT CUSTOMER
    const [user, setUser] = useState<AuthUser | null>(null);

    // SECTION 3.2: SESSION VERIFICATION STATUS
    const [isLoading, setIsLoading] = useState(true);

    // ==========================================================
    // SECTION 4: REFRESH AUTHENTICATION
    //
    // PURPOSE:
    // Ask Express whether the browser has a valid login session.
    //
    // Express checks the lc_auth cookie against PostgreSQL.
    // ==========================================================

    const refreshAuth = useCallback(async () => {
        setIsLoading(true);

        try {
            // GET /api/auth/me
            const currentUser = await getCurrentUser();

            // Update shared React authentication state.
            setUser(currentUser);

        } catch (error) {
            // A network/server failure does not necessarily mean
            // the customer's session has expired.
            console.error("Unable to verify authentication:", error);

        } finally {
            setIsLoading(false);
        }
    }, []);

    // ==========================================================
    // SECTION 5: CHECK LOGIN WHEN APPLICATION STARTS
    //
    // PURPOSE:
    // Restore the signed-in customer after a browser refresh.
    // ==========================================================

    useEffect(() => {
        void refreshAuth();
    }, [refreshAuth]);

    // ==========================================================
    // SECTION 6: SHARE AUTHENTICATION STATE
    // ==========================================================

    return (
        <AuthContext.Provider
            value={{
                user,
                isLoading,
                refreshAuth,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}
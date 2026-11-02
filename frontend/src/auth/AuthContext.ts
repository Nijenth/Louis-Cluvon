// ============================================================
// FILE: frontend/src/auth/AuthContext.ts
//
// PURPOSE:
// Share customer authentication information throughout
// the Louis Cluvon React application.
// ============================================================

// SECTION 1: IMPORTS
import { createContext, useContext } from "react";
import type { AuthUser } from "../api/auth";

// ============================================================
// SECTION 2: AUTHENTICATION CONTEXT TYPE
// ============================================================

export type AuthContextValue = {
    // Currently authenticated customer.
    // Null means no authenticated customer is known.
    user: AuthUser | null;

    // True while checking the existing session.
    isLoading: boolean;

    // Request the latest customer identity from Express.
    refreshAuth: () => Promise<void>;
};

// ============================================================
// SECTION 3: CREATE AUTHENTICATION CONTEXT
// ============================================================

export const AuthContext = createContext<AuthContextValue | null>(
    null,
);

// ============================================================
// SECTION 4: CUSTOM HOOK
//
// PURPOSE:
// Allow components to access shared authentication state.
// ============================================================

export function useAuth(): AuthContextValue {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error("useAuth must be used inside AuthProvider");
    }

    return context;
}
// ============================================================
// FILE: frontend/src/api/auth.ts
//
// PURPOSE:
// Connect the React storefront to our Express authentication API.
//
// SECURITY:
// - Passwords are sent only to authentication endpoints.
// - Authentication cookies are managed by the browser.
// - Never store authentication tokens in localStorage.
// ============================================================

// ============================================================
// SECTION 1: CUSTOMER TYPES
// ============================================================

// Safe customer information returned by Express.
export type AuthUser = {
    id: string;
    email: string;
    displayName: string | null;
};

// Data required to register a customer.
export type RegisterInput = {
    email: string;
    password: string;
    displayName?: string;
};

// Data required to log in.
export type LoginInput = {
    email: string;
    password: string;
};

// API responses.
type RegisterResponse = {
    message: string;
    user: AuthUser & {
        createdAt: string;
    };
};

type LoginResponse = {
    message: string;
    user: AuthUser;
};

type CurrentUserResponse = {
    authenticated: true;
    user: AuthUser;
};

// ============================================================
// SECTION 2: SHARED API REQUEST HANDLER
//
// PURPOSE:
// Send requests to Express and handle API errors.
// ============================================================

async function authRequest<T>(
    path: string,
    options: RequestInit = {},
): Promise<T> {
    const response = await fetch(`/api/auth/${path}`, {
        ...options,

        // Send and receive the HttpOnly authentication cookie.
        credentials: "same-origin",
    });

    // SECTION 2.1: HANDLE UNSUCCESSFUL RESPONSES
    if (!response.ok) {
        const payload: unknown = await response
            .json()
            .catch(() => null);

        let message = "Authentication request failed.";

        if (
            typeof payload === "object" &&
            payload !== null &&
            "error" in payload &&
            typeof payload.error === "string"
        ) {
            message = payload.error;
        }

        throw new Error(message);
    }

    // SECTION 2.2: RETURN THE SUCCESSFUL RESPONSE
    return (await response.json()) as T;
}

// ============================================================
// SECTION 3: REGISTER CUSTOMER
//
// POST /api/auth/register
// ============================================================

export async function registerUser(
    input: RegisterInput,
): Promise<RegisterResponse> {
    return authRequest<RegisterResponse>("register", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(input),
    });
}

// ============================================================
// SECTION 4: LOGIN CUSTOMER
//
// POST /api/auth/login
//
// Express verifies the password and sets the lc_auth cookie.
// ============================================================

export async function loginUser(
    input: LoginInput,
): Promise<LoginResponse> {
    return authRequest<LoginResponse>("login", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(input),
    });
}

// ============================================================
// SECTION 5: GET CURRENT CUSTOMER
//
// GET /api/auth/me
//
// Returns null when the customer is not logged in.
// ============================================================

export async function getCurrentUser(): Promise<AuthUser | null> {
    const response = await fetch("/api/auth/me", {
        method: "GET",
        credentials: "same-origin",
    });

    // No valid authentication session.
    if (response.status === 401) {
        return null;
    }

    // Other failures should not be treated as logged out.
    if (!response.ok) {
        throw new Error("Unable to retrieve customer account.");
    }

    const data = (await response.json()) as CurrentUserResponse;

    return data.user;
}

// ============================================================
// SECTION 6: LOGOUT CUSTOMER
//
// POST /api/auth/logout
//
// Express revokes the PostgreSQL session and clears the cookie.
// ============================================================

export async function logoutUser(): Promise<void> {
    await authRequest<{ message: string }>("logout", {
        method: "POST",
    });
}
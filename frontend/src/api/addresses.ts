
/**
 * ============================================================
 * FILE: frontend/src/api/addresses.ts
 *
 * PURPOSE:
 * Connect the Louis Cluvon React storefront to the
 * authenticated customer address API.
 *
 * ENDPOINTS:
 * GET    /api/account/addresses
 * POST   /api/account/addresses
 * PATCH  /api/account/addresses/:id
 * DELETE /api/account/addresses/:id
 *
 * SECURITY:
 * The browser automatically includes the HttpOnly session
 * cookie. JavaScript never needs to read the secret token.
 * ============================================================
 */

// ============================================================
// SECTION 1: CUSTOMER ADDRESS TYPE
// ============================================================

export type CustomerAddress = {
    id: string;

    label: string | null;
    recipientName: string;
    phone: string | null;

    line1: string;
    line2: string | null;

    city: string;
    region: string | null;
    postalCode: string;
    countryCode: string;

    createdAt: string;
    updatedAt: string;
};

// ============================================================
// SECTION 2: ADDRESS FORM INPUT TYPE
//
// These are the fields a customer can submit.
// We never submit userId because the backend determines
// ownership from the authenticated customer session.
// ============================================================

export type AddressInput = {
    label?: string | null;

    recipientName: string;
    phone?: string | null;

    line1: string;
    line2?: string | null;

    city: string;
    region?: string | null;
    postalCode: string;
    countryCode: string;
};

// PATCH allows updating only selected address fields.
export type AddressUpdateInput = Partial<AddressInput>;

// ============================================================
// SECTION 3: SHARED API RESPONSE HANDLER
//
// PURPOSE:
// - Read the server's JSON response.
// - Throw an error for failed HTTP requests.
// - Return the expected response data on success.
// ============================================================

async function readApiResponse<T>(
    response: Response,
): Promise<T> {

    const data: unknown = await response.json();

    if (!response.ok) {
        let message = "Address request failed.";

        if (
            typeof data === "object" &&
            data !== null &&
            "error" in data &&
            typeof data.error === "string"
        ) {
            message = data.error;
        }

        throw new Error(message);
    }

    return data as T;
}

// ============================================================
// SECTION 4: GET CUSTOMER ADDRESSES
//
// Retrieve addresses belonging to the signed-in customer.
// ============================================================

export async function getCustomerAddresses():
    Promise<CustomerAddress[]> {

    const response = await fetch("/api/account/addresses", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
    });

    const data = await readApiResponse<{
        addresses: CustomerAddress[];
    }>(response);

    return data.addresses;
}

// ============================================================
// SECTION 5: CREATE CUSTOMER ADDRESS
// ============================================================

export async function createCustomerAddress(
    input: AddressInput,
): Promise<CustomerAddress> {

    const response = await fetch("/api/account/addresses", {
        method: "POST",

        credentials: "same-origin",

        headers: {
            "Content-Type": "application/json",
        },

        body: JSON.stringify(input),
    });

    const data = await readApiResponse<{
        message: string;
        address: CustomerAddress;
    }>(response);

    return data.address;
}

// ============================================================
// SECTION 6: UPDATE CUSTOMER ADDRESS
//
// PATCH modifies only fields supplied in the input.
// ============================================================

export async function updateCustomerAddress(
    addressId: string,
    input: AddressUpdateInput,
): Promise<CustomerAddress> {

    const response = await fetch(
        `/api/account/addresses/${encodeURIComponent(addressId)}`,
        {
            method: "PATCH",

            credentials: "same-origin",

            headers: {
                "Content-Type": "application/json",
            },

            body: JSON.stringify(input),
        },
    );

    const data = await readApiResponse<{
        message: string;
        address: CustomerAddress;
    }>(response);

    return data.address;
}

// ============================================================
// SECTION 7: DELETE CUSTOMER ADDRESS
//
// The backend checks ownership before deleting.
// ============================================================

export async function deleteCustomerAddress(
    addressId: string,
): Promise<void> {

    const response = await fetch(
        `/api/account/addresses/${encodeURIComponent(addressId)}`,
        {
            method: "DELETE",
            credentials: "same-origin",
        },
    );

    await readApiResponse<{
        message: string;
    }>(response);
}

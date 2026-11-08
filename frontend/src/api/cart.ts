// ==========================================================
// FILE: frontend/src/api/cart.ts
//
// PURPOSE:
// Centralize communication with the Express shopping cart API.
//
// React components will use these functions instead of
// repeating fetch() requests throughout the application.
// ==========================================================

// SECTION 1: MONEY TYPE
// The backend stores USD $4,800 as 480000 cents.
import { readJsonResponse } from "./http";

export type CartMoney = {
  amount: number;
  currency: string;
};

// SECTION 2: CART ITEM TYPE
// Describes one product variant saved in PostgreSQL.
export type CartItem = {
  id: string;
  sku: string;
  productName: string;
  productSlug: string;

  options: Record<string, string>;

  quantity: number;

  unitPrice: CartMoney;
  lineTotal: CartMoney;

  availability: "IN_STOCK" | "LOW_STOCK" | "SOLD_OUT";
};

// SECTION 3: CART API RESPONSE
export type CartResponse = {
  items: CartItem[];
};

// ==========================================================
// SECTION 4: GET SHOPPING CART
//
// ENDPOINT: GET /api/cart
//
// PURPOSE:
// Retrieve the current guest customer's saved cart.
// ==========================================================

// Adds one variant to the bag. Throws ApiError: 409 = not enough stock.
export async function addCartItem(sku: string, quantity = 1): Promise<void> {
  const response = await fetch("/api/cart/items", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sku, quantity }),
  });
  await readJsonResponse<unknown>(response, "Unable to add this product to your bag.");
}

export async function getCart(): Promise<CartResponse> {
  const response = await fetch("/api/cart", {
    method: "GET",

    // Include the existing guest-cart cookie.
    credentials: "same-origin",
  });

  if (!response.ok) {
    throw new Error("Unable to load shopping bag");
  }

  const data: unknown = await response.json();

  // Check the minimum response structure before using it.
  if (
    typeof data !== "object" ||
    data === null ||
    !("items" in data) ||
    !Array.isArray(data.items)
  ) {
    throw new Error("Invalid shopping bag response");
  }

  return data as CartResponse;
}

// ==========================================================
// SECTION 5: UPDATE SHOPPING CART ITEM QUANTITY
//
// PURPOSE:
// Replace the quantity of an existing cart item.
//
// Example:
// Current quantity: 10
// Requested quantity: 3
// Final quantity: 3
// ==========================================================

export async function updateCartItemQuantity(
  itemId: string,
  quantity: number,
): Promise<CartResponse> {
  const response = await fetch(
    `/api/cart/items/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      credentials: "same-origin",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({ quantity }),
    },
  );

  // SECTION 5.1: HANDLE REQUEST FAILURES
  if (!response.ok) {
    throw new Error(
      response.status === 409
        ? "Requested quantity exceeds available stock."
        : "Unable to update shopping bag quantity.",
    );
  }

  // SECTION 5.2: REFRESH THE CART
  // Read authoritative prices, totals and quantities
  // from Express after the update succeeds.
  return getCart();
}

// ==========================================================
// SECTION 6: REMOVE A SHOPPING CART ITEM
//
// PURPOSE:
// Delete an entire cart item, regardless of its quantity.
// ==========================================================

export async function removeCartItem(
  itemId: string,
): Promise<CartResponse> {
  const response = await fetch(
    `/api/cart/items/${encodeURIComponent(itemId)}`,
    {
      method: "DELETE",
      credentials: "same-origin",
    },
  );

  if (!response.ok) {
    throw new Error("Unable to remove item from shopping bag.");
  }

  // Refresh the cart to get the remaining products.
  return getCart();
}


// ============================================================
// SECTION 7: MERGE GUEST CART INTO CUSTOMER CART
//
// ENDPOINT: POST /api/cart/merge
//
// PURPOSE:
// Transfer an existing guest shopping bag into the
// currently authenticated customer's persistent cart.
//
// SECURITY:
// - Cookies are sent automatically.
// - No userId is sent from React.
// - Express determines the customer from the login session.
// ============================================================

export type CartMergeResponse = {
  merged: boolean;
  mergedVariants: number;
};

export async function mergeGuestCart(): Promise<CartMergeResponse> {

  // SECTION 7.1: REQUEST SERVER-SIDE CART MERGE
  const response = await fetch("/api/cart/merge", {
    method: "POST",
    credentials: "same-origin",
  });

  // SECTION 7.2: HANDLE STOCK OR QUANTITY CONFLICTS
  if (response.status === 409) {
    throw new Error(
      "Your guest bag could not be merged because of stock or quantity limits. Your guest items were preserved.",
    );
  }

  // SECTION 7.3: HANDLE OTHER REQUEST FAILURES
  if (!response.ok) {
    throw new Error(
      "The guest bag merge could not be completed or confirmed. Please check your shopping bag.",
    );
  }

  // SECTION 7.4: VALIDATE THE SERVER RESPONSE
  const result: unknown = await response.json();

  if (
    typeof result !== "object" ||
    result === null ||
    !("merged" in result) ||
    typeof result.merged !== "boolean" ||
    !("mergedVariants" in result) ||
    typeof result.mergedVariants !== "number"
  ) {
    throw new Error("Invalid cart merge response.");
  }

  return result as CartMergeResponse;
}

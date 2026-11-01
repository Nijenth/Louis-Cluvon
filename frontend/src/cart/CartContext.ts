// ==========================================================
// FILE: frontend/src/cart/CartContext.ts
//
// PURPOSE:
// Share shopping-bag information between React components.
//
// The header, product pages, and shopping bag will use
// the same cart count.
// ==========================================================

import { createContext, useContext } from "react";

// SECTION 1: SHARED CART DATA
export type CartContextValue = {
  // null means the cart count hasn't been loaded.
  itemCount: number | null;

  // Reload the cart count from Express.
  refreshCart: () => Promise<void>;
};

// SECTION 2: CREATE THE CONTEXT
export const CartContext = createContext<CartContextValue | null>(
  null,
);

// SECTION 3: CUSTOM REACT HOOK
// Components use this hook to access the shared cart data.
export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error("useCart must be used inside CartProvider");
  }

  return context;
}
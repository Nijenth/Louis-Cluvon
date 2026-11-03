// ==========================================================
// FILE: frontend/src/cart/CartProvider.tsx
//
// PURPOSE:
// Maintain the shopping-bag count for the entire website.
//
// Express remains the authoritative source of cart data.
// ==========================================================

import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { getCart } from "../api/cart";
import { CartContext } from "./CartContext";
// ============================================================
// SECTION: AUTHENTICATION STATE INTEGRATION
//
// PURPOSE:
// Detect when the signed-in customer changes so that
// the shopping-bag counter can be refreshed.
// ============================================================

import { useAuth } from "../auth/AuthContext";

// SECTION 1: PROVIDER PROPS
type CartProviderProps = {
  children: ReactNode;
};

// SECTION 2: SHARED CART PROVIDER
export function CartProvider({ children }: CartProviderProps) {
  const [itemCount, setItemCount] = useState<number | null>(null);

  // ============================================================
  // SECTION: TRACK AUTHENTICATED CUSTOMER
  //
  // user identifies the current customer.
  // isLoading tells us whether authentication is being restored.
  // ============================================================

  const { user, isLoading } = useAuth();

  // ========================================================
  // SECTION 3: REFRESH CART COUNT
  //
  // Ask Express for the current cart, then sum quantities.
  // ========================================================

  const refreshCart = useCallback(async () => {
    try {
      const cart = await getCart();

      // Example:
      // Keystone Bag quantity 2 + Meridian Suit quantity 2 = 4.
      const totalQuantity = cart.items.reduce(
        (total, item) => total + item.quantity,
        0,
      );

      setItemCount(totalQuantity);
    } catch (error) {
      console.error("Unable to refresh cart count:", error);

      // Unknown is different from an empty cart.
      setItemCount(null);
    }
  }, []);


  // ==========================================================
  // SECTION 4: SYNCHRONIZE CART WITH AUTHENTICATION
  //
  // PURPOSE:
  // Refresh the shopping bag whenever:
  // 1. Authentication finishes loading.
  // 2. A guest signs in.
  // 3. A customer signs out.
  // 4. The authenticated customer changes.
  //
  // SECURITY:
  // Never reuse another customer's displayed cart count.
  // The backend decides which cart belongs to the session.
  // ==========================================================

  useEffect(() => {

    // Wait until AuthProvider finishes checking the session.
    if (isLoading) {
      return;
    }

    // Clear the previous displayed count while fetching
    // the current shopper's authoritative cart.
    setItemCount(null);

    // GET /api/cart determines the correct cart from cookies.
    void refreshCart();

  }, [isLoading, user?.id, refreshCart]);


  // SECTION 5: MAKE CART DATA AVAILABLE TO COMPONENTS
  return (
    <CartContext.Provider value={{ itemCount, refreshCart }}>
      {children}
    </CartContext.Provider>
  );
}
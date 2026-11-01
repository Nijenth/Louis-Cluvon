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

  // SECTION 1: PROVIDER PROPS
  type CartProviderProps = {
    children: ReactNode;
  };

  // SECTION 2: SHARED CART PROVIDER
  export function CartProvider({ children }: CartProviderProps) {
    const [itemCount, setItemCount] = useState<number | null>(null);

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

    // SECTION 4: LOAD THE CART WHEN THE PROVIDER MOUNTS
    useEffect(() => {
      void refreshCart();
    }, [refreshCart]);

    // SECTION 5: MAKE CART DATA AVAILABLE TO COMPONENTS
    return (
      <CartContext.Provider value={{ itemCount, refreshCart }}>
        {children}
      </CartContext.Provider>
    );
  }
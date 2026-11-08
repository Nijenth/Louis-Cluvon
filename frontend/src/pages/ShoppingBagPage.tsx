
/**
 * ============================================================
 * FILE: frontend/src/pages/ShoppingBagPage.tsx
 *
 * PURPOSE:
 * Display the guest customer's shopping bag using data
 * retrieved from the Louis Cluvon Express API.
 *
 * IMPORTANT:
 * All prices come from the backend, not React.
 * ============================================================
 */

// SECTION 1: IMPORTS
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useCart } from "../cart/CartContext";

// ==========================================================
// SECTION: SHOPPING CART API
// Retrieve and modify the customer's PostgreSQL-backed cart.
// ==========================================================

import {
  getCart,
  updateCartItemQuantity,
  removeCartItem,
  type CartItem,
  type CartMoney,
} from "../api/cart";

import "./ShoppingBagPage.css";
import { usePageTitle } from "../utils/usePageTitle";

// SECTION 2: FORMAT DATABASE PRICES
// PostgreSQL stores $4,800 as 480000 cents.
function formatMoney(price: CartMoney): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: price.currency,
  }).format(price.amount / 100);
}

// ============================================================
// SECTION 3: SHOPPING BAG PAGE
// ============================================================

export default function ShoppingBagPage() {
  usePageTitle("Shopping Bag");
  // Store the cart items returned by Express.
  const [items, setItems] = useState<CartItem[]>([]);

  // Track loading and request failures.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ==========================================================
  // SECTION: SHOPPING BAG ACTION STATE
  //
  // PURPOSE:
  // Prevent overlapping cart modifications and display errors.
  // ==========================================================

  // Stores the ID of the item currently being modified.
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Stores errors from quantity changes or item removal.
  const [actionError, setActionError] = useState<string | null>(null);

  // ==========================================================
  // SECTION: SHARED SHOPPING BAG COUNTER
  //
  // PURPOSE:
  // Keep the site header synchronized with PostgreSQL.
  // ==========================================================

  const { refreshCart } = useCart();

  // ==========================================================
  // SECTION 4: LOAD THE SHOPPING CART
  // ==========================================================

  useEffect(() => {
    let active = true;

    async function loadCart() {
      try {
        const cart = await getCart();

        // Avoid updating state after the page unmounts.
        if (active) {
          setItems(cart.items);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load shopping bag",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadCart();

    return () => {
      active = false;
    };
  }, []);

  // ==========================================================
  // SECTION: UPDATE AN ITEM'S QUANTITY
  //
  // PURPOSE:
  // Replace the quantity in PostgreSQL using our PATCH API.
  // ==========================================================

  async function handleQuantityChange(
    item: CartItem,
    newQuantity: number,
  ) {
    // Our Express API currently permits quantities 1 to 10.
    if (
      busyItemId !== null ||
      !Number.isInteger(newQuantity) ||
      newQuantity < 1 ||
      newQuantity > 10
    ) {
      return;
    }

    setBusyItemId(item.id);
    setActionError(null);


    try {
      // PATCH the item and fetch the latest authoritative cart.
      const updatedCart = await updateCartItemQuantity(
        item.id,
        newQuantity,
      );

      // Update React with the latest database-backed values.
      setItems(updatedCart.items);

      // Refresh the shopping bag count in the shared header.
      await refreshCart();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Unable to change quantity.",
      );
    } finally {
      setBusyItemId(null);
    }
  }

  // ==========================================================
  // SECTION: REMOVE AN ITEM
  //
  // PURPOSE:
  // Delete the entire cart item using our Express DELETE API.
  // ==========================================================

  async function handleRemoveItem(itemId: string) {
    if (busyItemId !== null) return;

    setBusyItemId(itemId);
    setActionError(null);

    try {
      // DELETE the item and retrieve the updated cart.
      const updatedCart = await removeCartItem(itemId);

      // Update React with the latest database-backed values.
      setItems(updatedCart.items);

      // Refresh the shopping bag count in the shared header.
      await refreshCart();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Unable to remove product.",
      );
    } finally {
      setBusyItemId(null);
    }
  }

  // ==========================================================
  // SECTION 5: CALCULATE THE DISPLAYED SUBTOTAL
  //
  // Use backend-provided line totals.
  // Do not mix different currencies in one subtotal.
  // ==========================================================

  const currency = items[0]?.lineTotal.currency ?? "USD";

  const hasMixedCurrencies = items.some(
    (item) => item.lineTotal.currency !== currency,
  );

  const subtotalAmount = items.reduce(
    (total, item) => total + item.lineTotal.amount,
    0,
  );

  // ==========================================================
  // SECTION 6: RENDER
  // ==========================================================

  return (
    <main className="lc-shopping-bag">
      <header className="lc-shopping-bag-header">
        <Link to="/collections">
          ← Continue Shopping
        </Link>

        <h1>Your Shopping Bag</h1>
      </header>

      {/* SECTION: LOADING */}
      {loading && <p>Loading your shopping bag...</p>}

      {/* SECTION: ERROR */}
      {error && <p role="alert">{error}</p>}

      {/* Display errors from PATCH or DELETE requests. */}
      {actionError && (
        <p role="alert" className="lc-bag-action-error">
          {actionError}
        </p>
      )}

      {/* SECTION: EMPTY BAG */}
      {!loading && !error && items.length === 0 && (
        <section className="lc-shopping-bag-empty">
          <p>Your shopping bag is currently empty.</p>

          <Link to="/collections">
            Explore the Collection
          </Link>
        </section>
      )}

      {/* SECTION: CART ITEMS */}
      {!loading && !error && items.length > 0 && (
        <>
          <div className="lc-shopping-bag-items">
            {items.map((item) => (
              <article
                className="lc-shopping-bag-item"
                key={item.id}
              >
                <div className="lc-shopping-bag-item-details">
                  <h2>{item.productName}</h2>

                  <p className="lc-shopping-bag-reference">
                    Ref. {item.sku}
                  </p>

                  {/* ======================================================
    SECTION: INTERACTIVE QUANTITY CONTROLS
    ====================================================== */}

                  <div className="lc-bag-quantity-controls">
                    {/* DECREASE QUANTITY */}
                    <button
                      type="button"
                      aria-label={`Decrease quantity for ${item.sku}`}
                      onClick={() =>
                        void handleQuantityChange(item, item.quantity - 1)
                      }
                      disabled={busyItemId !== null || item.quantity <= 1}
                    >
                      −
                    </button>

                    {/* CURRENT QUANTITY */}
                    <span aria-live="polite">
                      {item.quantity}
                    </span>

                    {/* INCREASE QUANTITY */}
                    <button
                      type="button"
                      aria-label={`Increase quantity for ${item.sku}`}
                      onClick={() =>
                        void handleQuantityChange(item, item.quantity + 1)
                      }
                      disabled={
                        busyItemId !== null ||
                        item.quantity >= 10 ||
                        item.availability === "SOLD_OUT"
                      }
                    >
                      +
                    </button>

                    {/* REMOVE THE ENTIRE CART ITEM */}
                    <button
                      type="button"
                      className="lc-bag-remove"
                      onClick={() => void handleRemoveItem(item.id)}
                      disabled={busyItemId !== null}
                    >
                      Remove
                    </button>
                  </div>

                  {item.availability === "SOLD_OUT" && (
                    <p className="lc-shopping-bag-warning">
                      This configuration is no longer available.
                    </p>
                  )}

                  <Link to={`/products/${item.productSlug}`}>
                    View Product
                  </Link>
                </div>

                <div className="lc-shopping-bag-item-price">
                  <p>
                    {formatMoney(item.unitPrice)} each
                  </p>

                  <strong>
                    {formatMoney(item.lineTotal)}
                  </strong>
                </div>
              </article>
            ))}
          </div>

          {/* SECTION: SUBTOTAL */}
          <section className="lc-shopping-bag-summary">
            <div className="lc-shopping-bag-subtotal">
              <h2>Subtotal</h2>

              <strong>
                {hasMixedCurrencies
                  ? "Multiple currencies"
                  : formatMoney({
                    amount: subtotalAmount,
                    currency,
                  })}
              </strong>
            </div>

            <p>
              Shipping and taxes are not included.
            </p>

            <Link to="/checkout" className="lc-shopping-bag-checkout">
              Proceed to Checkout
            </Link>
          </section>
        </>
      )}
    </main>
  );
}
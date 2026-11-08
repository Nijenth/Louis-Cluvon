// ============================================================
// FILE: frontend/src/pages/CheckoutPage.tsx
// PURPOSE: Choose a delivery address, review the bag and
//          reserve the order.
//
// Prices, stock and totals shown here come from the API and
// are recalculated by Express when the order is placed.
// After the order is reserved, the customer is sent to Stripe's
// hosted page to pay. If payment can't start, they land on the
// order page, where they can try again while it is reserved.
// ============================================================

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { getCart, type CartItem } from "../api/cart";
import { getCustomerAddresses, type CustomerAddress } from "../api/addresses";
import {
  formatOrderMoney,
  isStripeCheckoutUrl,
  OrderApiError,
  placeOrder,
  startPayment,
} from "../api/orders";
import { useAuth } from "../auth/AuthContext";
import { useCart } from "../cart/CartContext";
import "./ShoppingBagPage.css";
import "./CheckoutPage.css";
import { countryName } from "../utils/country";
import { usePageTitle } from "../utils/usePageTitle";

type LoadedCheckout = {
  items: CartItem[];
  addresses: CustomerAddress[];
};

export default function CheckoutPage() {
  usePageTitle("Checkout");
  const { user, isLoading: isLoadingAuth } = useAuth();
  const { refreshCart } = useCart();
  const navigate = useNavigate();

  const [checkout, setCheckout] = useState<LoadedCheckout | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [isPlacing, setIsPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);

  // One key per checkout attempt. Retrying the same attempt reuses
  // it, so the backend returns the existing order instead of a new one.
  const idempotencyKey = useRef<string | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const [cart, addresses] = await Promise.all([
          getCart(),
          getCustomerAddresses(),
        ]);
        if (cancelled) {
          return;
        }
        setCheckout({ items: cart.items, addresses });
        setSelectedAddressId(addresses[0]?.id ?? null);
      } catch {
        if (!cancelled) {
          setLoadError("We couldn't load your checkout. Please try again.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  function chooseAddress(addressId: string) {
    setSelectedAddressId(addressId);
    // A different address is a different request, so it needs a new key.
    idempotencyKey.current = null;
    setPlaceError(null);
  }

  async function handlePlaceOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedAddressId || isPlacing) {
      return;
    }

    idempotencyKey.current ??= crypto.randomUUID();
    setIsPlacing(true);
    setPlaceError(null);

    try {
      const { order } = await placeOrder({
        addressId: selectedAddressId,
        idempotencyKey: idempotencyKey.current,
      });
      idempotencyKey.current = null;
      await refreshCart();

      const orderPage = `/account/orders/${encodeURIComponent(order.orderNumber)}`;
      try {
        const { url } = await startPayment(order.orderNumber);
        if (isStripeCheckoutUrl(url)) {
          window.location.assign(url);
          return;
        }
      } catch {
        // Payment unavailable or failed to start; the order page
        // explains the reservation and offers "Pay Now".
      }
      navigate(orderPage, { replace: true });
    } catch (error) {
      if (error instanceof OrderApiError) {
        if (error.status === 401) {
          setPlaceError("Your session has ended. Please sign in again.");
        } else if (error.status === 501) {
          setPlaceError("Checkout isn't available yet.");
        } else {
          setPlaceError(error.message);
        }
        // The server answered, so this attempt is finished. A new
        // attempt gets a fresh key.
        idempotencyKey.current = null;
      } else {
        // Network failure: keep the key so a retry can't double-order.
        setPlaceError("We couldn't reach the store. Please try again.");
      }
    } finally {
      setIsPlacing(false);
    }
  }

  const items = checkout?.items ?? [];
  const addresses = checkout?.addresses ?? [];
  const currencies = new Set(items.map((item) => item.lineTotal.currency));
  const currency = items[0]?.lineTotal.currency ?? "USD";
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal.amount, 0);
  const hasSoldOutItem = items.some((item) => item.availability === "SOLD_OUT");

  return (
    <main className="lc-shopping-bag lc-checkout">
      <header className="lc-shopping-bag-header">
        <Link to="/bag">← Back to Shopping Bag</Link>
        <h1>Checkout</h1>
      </header>

      {isLoadingAuth ? (
        <p role="status">Checking your account...</p>
      ) : !user ? (
        <section className="lc-checkout-panel">
          <h2>Sign In to Check Out</h2>
          <p>Your bag is saved and will be waiting after you sign in.</p>
          <Link to="/login" className="lc-checkout-button">
            Sign In
          </Link>
        </section>
      ) : loadError ? (
        <p role="alert" className="lc-checkout-error">
          {loadError}
        </p>
      ) : !checkout ? (
        <p role="status">Loading your checkout...</p>
      ) : items.length === 0 ? (
        <section className="lc-checkout-panel">
          <h2>Your Bag Is Empty</h2>
          <Link to="/collections" className="lc-checkout-button">
            Continue Shopping
          </Link>
        </section>
      ) : (
        <form className="lc-checkout-layout" onSubmit={(event) => void handlePlaceOrder(event)}>
          <section className="lc-checkout-section" aria-labelledby="lc-checkout-address-heading">
            <h2 id="lc-checkout-address-heading">Delivery Address</h2>

            {addresses.length === 0 ? (
              <div className="lc-checkout-panel">
                <p>Add a delivery address to continue.</p>
                <Link to="/account/addresses" className="lc-checkout-button">
                  Add a Delivery Address
                </Link>
              </div>
            ) : (
              <fieldset className="lc-checkout-addresses">
                <legend className="lc-visually-hidden">Choose a delivery address</legend>
                {addresses.map((address) => (
                  <label
                    key={address.id}
                    className={`lc-checkout-address${
                      address.id === selectedAddressId ? " lc-checkout-address--selected" : ""
                    }`}
                  >
                    <input
                      type="radio"
                      name="addressId"
                      value={address.id}
                      checked={address.id === selectedAddressId}
                      onChange={() => chooseAddress(address.id)}
                      disabled={isPlacing}
                    />
                    <span>
                      <strong>{address.label || address.recipientName}</strong>
                      <span>{address.recipientName}</span>
                      <span>{address.line1}</span>
                      {address.line2 && <span>{address.line2}</span>}
                      <span>
                        {address.city}
                        {address.region ? `, ${address.region}` : ""} {address.postalCode}
                      </span>
                      <span>{countryName(address.countryCode)}</span>
                    </span>
                  </label>
                ))}
                <Link to="/account/addresses" className="lc-checkout-link">
                  Manage addresses
                </Link>
              </fieldset>
            )}
          </section>

          <section className="lc-checkout-section" aria-labelledby="lc-checkout-review-heading">
            <h2 id="lc-checkout-review-heading">Order Review</h2>

            <ul className="lc-checkout-items">
              {items.map((item) => (
                <li key={item.id}>
                  <span>
                    <strong>{item.productName}</strong>
                    <span className="lc-checkout-muted">Ref. {item.sku}</span>
                    <span className="lc-checkout-muted">Qty {item.quantity}</span>
                    {item.availability === "SOLD_OUT" && (
                      <span className="lc-checkout-error">Sold out — remove it from your bag.</span>
                    )}
                  </span>
                  <span>{formatOrderMoney(item.lineTotal.amount, item.lineTotal.currency)}</span>
                </li>
              ))}
            </ul>

            <div className="lc-shopping-bag-subtotal">
              <h3>Subtotal</h3>
              <strong>
                {currencies.size > 1 ? "Multiple currencies" : formatOrderMoney(subtotal, currency)}
              </strong>
            </div>
            <p className="lc-checkout-muted">
              The final total is confirmed when you place the order.
            </p>
            <p className="lc-checkout-notice">
              Placing your order reserves your items, then takes you to Stripe to
              pay securely. This store runs in Stripe test mode: no real money
              is taken.
            </p>

            {placeError && (
              <p role="alert" className="lc-checkout-error">
                {placeError}
              </p>
            )}

            <button
              type="submit"
              className="lc-checkout-button"
              disabled={
                isPlacing ||
                !selectedAddressId ||
                currencies.size > 1 ||
                hasSoldOutItem
              }
            >
              {isPlacing ? "Placing Order..." : "Place Order and Pay"}
            </button>
          </section>
        </form>
      )}
    </main>
  );
}

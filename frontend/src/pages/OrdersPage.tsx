// ============================================================
// FILE: frontend/src/pages/OrdersPage.tsx
// PURPOSE: The signed-in customer's recent orders.
// ============================================================

import { useEffect, useState } from "react";
import { Link } from "react-router";

import {
  formatOrderMoney,
  getOrders,
  ORDER_STATUS_LABELS,
  type OrderSummary,
} from "../api/orders";
import { useAuth } from "../auth/AuthContext";
import "./ShoppingBagPage.css";
import "./CheckoutPage.css";
import { usePageTitle } from "../utils/usePageTitle";

function formatDate(isoInstant: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(isoInstant),
  );
}

export default function OrdersPage() {
  usePageTitle("Your Orders");
  const { user, isLoading: isLoadingAuth } = useAuth();
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const loaded = await getOrders();
        if (!cancelled) {
          setOrders(loaded);
        }
      } catch {
        if (!cancelled) {
          setError("We couldn't load your orders. Please try again.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <main className="lc-shopping-bag lc-checkout">
      <header className="lc-shopping-bag-header">
        <Link to="/account">← Your Account</Link>
        <h1>Your Orders</h1>
      </header>

      {isLoadingAuth ? (
        <p role="status">Checking your account...</p>
      ) : !user ? (
        <section className="lc-checkout-panel">
          <h2>Sign In Required</h2>
          <Link to="/login" className="lc-checkout-button">
            Sign In
          </Link>
        </section>
      ) : error ? (
        <p role="alert" className="lc-checkout-error">
          {error}
        </p>
      ) : !orders ? (
        <p role="status">Loading your orders...</p>
      ) : orders.length === 0 ? (
        <section className="lc-checkout-panel">
          <h2>No Orders Yet</h2>
          <Link to="/collections" className="lc-checkout-button">
            Start Shopping
          </Link>
        </section>
      ) : (
        <ul className="lc-orders-list" aria-label="Your orders">
          {orders.map((order) => (
            <li key={order.orderNumber}>
              <Link to={`/account/orders/${encodeURIComponent(order.orderNumber)}`}>
                {order.orderNumber}
              </Link>
              <span className="lc-checkout-muted">{formatDate(order.createdAt)}</span>
              <span>{ORDER_STATUS_LABELS[order.status]}</span>
              <strong>{formatOrderMoney(order.totalAmount, order.currency)}</strong>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

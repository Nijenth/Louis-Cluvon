// ============================================================
// FILE: frontend/src/pages/OrderDetailPage.tsx
// PURPOSE: Show one of the customer's orders. Checkout lands
//          here, so a fresh order doubles as the confirmation.
// ============================================================

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";

import {
  formatOrderMoney,
  getOrder,
  ORDER_STATUS_LABELS,
  OrderApiError,
  type OrderDetail,
} from "../api/orders";
import { useAuth } from "../auth/AuthContext";
import "./ShoppingBagPage.css";
import "./CheckoutPage.css";

// Reservation times are stored in UTC; show them in the customer's time.
function formatTime(isoInstant: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(isoInstant));
}

export default function OrderDetailPage() {
  const { orderNumber = "" } = useParams();
  const { user, isLoading: isLoadingAuth } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const loaded = await getOrder(orderNumber);
        if (!cancelled) {
          setOrder(loaded);
        }
      } catch (caught) {
        if (!cancelled) {
          setError(
            caught instanceof OrderApiError && caught.status === 404
              ? "We couldn't find that order."
              : "We couldn't load this order. Please try again.",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, orderNumber]);

  const isReserved = order?.status === "PENDING_PAYMENT";

  return (
    <main className="lc-shopping-bag lc-checkout">
      <header className="lc-shopping-bag-header">
        <Link to="/account/orders">← Your Orders</Link>
        <h1>{isReserved ? "Order Reserved" : "Order Details"}</h1>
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
      ) : !order ? (
        <p role="status">Loading your order...</p>
      ) : (
        <div className="lc-checkout-layout">
          <section className="lc-checkout-section" aria-labelledby="lc-order-summary-heading">
            <h2 id="lc-order-summary-heading">Order {order.orderNumber}</h2>
            <dl className="lc-order-facts">
              <div>
                <dt>Status</dt>
                <dd>{ORDER_STATUS_LABELS[order.status]}</dd>
              </div>
              <div>
                <dt>Placed</dt>
                <dd>{formatTime(order.createdAt)}</dd>
              </div>
            </dl>

            {isReserved && order.reservationExpiresAt && (
              <p className="lc-checkout-notice" role="status">
                Your items are reserved until {formatTime(order.reservationExpiresAt)}.
                Online payment is coming soon; after that time the reservation is
                released and the order is cancelled.
              </p>
            )}

            <h3>Delivery Address</h3>
            <address className="lc-order-address">
              <span>{order.shippingRecipientName}</span>
              <span>{order.shippingLine1}</span>
              {order.shippingLine2 && <span>{order.shippingLine2}</span>}
              <span>
                {order.shippingCity}
                {order.shippingRegion ? `, ${order.shippingRegion}` : ""}{" "}
                {order.shippingPostalCode}
              </span>
              <span>{order.shippingCountryCode}</span>
            </address>
          </section>

          <section className="lc-checkout-section" aria-labelledby="lc-order-items-heading">
            <h2 id="lc-order-items-heading">Items</h2>
            <ul className="lc-checkout-items">
              {order.items.map((item) => (
                <li key={item.sku}>
                  <span>
                    <strong>{item.productName}</strong>
                    <span className="lc-checkout-muted">Ref. {item.sku}</span>
                    <span className="lc-checkout-muted">
                      Qty {item.quantity} × {formatOrderMoney(item.unitPriceAmount, order.currency)}
                    </span>
                  </span>
                  <span>{formatOrderMoney(item.lineTotalAmount, order.currency)}</span>
                </li>
              ))}
            </ul>

            <dl className="lc-order-totals">
              <div>
                <dt>Subtotal</dt>
                <dd>{formatOrderMoney(order.subtotalAmount, order.currency)}</dd>
              </div>
              <div>
                <dt>Shipping</dt>
                <dd>{formatOrderMoney(order.shippingAmount, order.currency)}</dd>
              </div>
              <div>
                <dt>Tax</dt>
                <dd>{formatOrderMoney(order.taxAmount, order.currency)}</dd>
              </div>
              <div className="lc-order-total">
                <dt>Total</dt>
                <dd>{formatOrderMoney(order.totalAmount, order.currency)}</dd>
              </div>
            </dl>

            <Link to="/collections" className="lc-checkout-button">
              Continue Shopping
            </Link>
          </section>
        </div>
      )}
    </main>
  );
}

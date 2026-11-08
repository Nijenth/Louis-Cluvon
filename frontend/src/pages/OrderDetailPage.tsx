// ============================================================
// FILE: frontend/src/pages/OrderDetailPage.tsx
// PURPOSE: Show one of the customer's orders, and let the
//          customer pay for it while it is reserved.
//
// Stripe sends the customer back here with ?payment=success or
// ?payment=cancelled. That redirect does NOT mark the order paid:
// only the verified Stripe webhook does, so after a success
// redirect this page re-checks the order for a short while.
// ============================================================

import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";

import {
  formatOrderMoney,
  getOrder,
  isStripeCheckoutUrl,
  ORDER_STATUS_LABELS,
  OrderApiError,
  startPayment,
  type OrderDetail,
} from "../api/orders";
import { useAuth } from "../auth/AuthContext";
import "./ShoppingBagPage.css";
import "./CheckoutPage.css";
import { countryName } from "../utils/country";
import { usePageTitle } from "../utils/usePageTitle";

// Reservation times are stored in UTC; show them in the customer's time.
function formatTime(isoInstant: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(isoInstant));
}

// How long to wait for Stripe's webhook after a successful payment.
const CONFIRMATION_CHECKS = 10;
const CONFIRMATION_INTERVAL_MS = 2_000;

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export default function OrderDetailPage() {
  const { orderNumber = "" } = useParams();
  usePageTitle(orderNumber ? `Order ${orderNumber}` : "Order");
  const [searchParams] = useSearchParams();
  const paymentReturn = searchParams.get("payment");
  const { user, isLoading: isLoadingAuth } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isStartingPayment, setIsStartingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        let loaded = await getOrder(orderNumber);
        if (cancelled) {
          return;
        }
        setOrder(loaded);

        // Back from Stripe: wait briefly for the webhook to confirm.
        if (paymentReturn === "success" && loaded.status === "PENDING_PAYMENT") {
          setIsConfirming(true);
          for (let check = 0; check < CONFIRMATION_CHECKS; check++) {
            await wait(CONFIRMATION_INTERVAL_MS);
            if (cancelled) {
              return;
            }
            loaded = await getOrder(orderNumber);
            if (cancelled) {
              return;
            }
            setOrder(loaded);
            if (loaded.status !== "PENDING_PAYMENT") {
              break;
            }
          }
          setIsConfirming(false);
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
  }, [user, orderNumber, paymentReturn]);

  async function handlePayNow() {
    if (!order || isStartingPayment) {
      return;
    }
    setIsStartingPayment(true);
    setPaymentError(null);
    try {
      const { url } = await startPayment(order.orderNumber);
      if (!isStripeCheckoutUrl(url)) {
        throw new Error("Unexpected payment page");
      }
      window.location.assign(url);
    } catch (caught) {
      setPaymentError(
        caught instanceof OrderApiError
          ? caught.message
          : "We couldn't start the payment. Please try again.",
      );
      setIsStartingPayment(false);
    }
  }

  const isReserved = order?.status === "PENDING_PAYMENT";
  const title = isReserved
    ? "Order Reserved"
    : order?.status === "CONFIRMED"
      ? "Order Confirmed"
      : "Order Details";

  return (
    <main className="lc-shopping-bag lc-checkout">
      <header className="lc-shopping-bag-header">
        <Link to="/account/orders">← Your Orders</Link>
        <h1>{title}</h1>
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

            {order.status === "CONFIRMED" && order.paidAt && (
              <p className="lc-checkout-notice" role="status">
                Payment received on {formatTime(order.paidAt)}. Thank you for your order.
              </p>
            )}

            {isReserved && isConfirming && (
              <p className="lc-checkout-notice" role="status">
                Payment received by Stripe. Confirming your order...
              </p>
            )}

            {isReserved && !isConfirming && paymentReturn === "success" && (
              <p className="lc-checkout-notice" role="status">
                We're still waiting for Stripe to confirm your payment. Refresh
                this page in a minute; you won't be charged twice.
              </p>
            )}

            {isReserved && !isConfirming && paymentReturn === "cancelled" && (
              <p className="lc-checkout-notice" role="status">
                Payment was cancelled. You can try again below.
              </p>
            )}

            {isReserved && order.reservationExpiresAt && (
              <p className="lc-checkout-notice">
                Your items are reserved until {formatTime(order.reservationExpiresAt)}.
                If the order isn't paid by then, the reservation is released and the
                order is cancelled.
              </p>
            )}

            {isReserved && !isConfirming && (
              <>
                {paymentError && (
                  <p role="alert" className="lc-checkout-error">
                    {paymentError}
                  </p>
                )}
                <button
                  type="button"
                  className="lc-checkout-button"
                  onClick={() => void handlePayNow()}
                  disabled={isStartingPayment}
                >
                  {isStartingPayment ? "Opening Stripe..." : "Pay Now"}
                </button>
              </>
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
              <span>{countryName(order.shippingCountryCode)}</span>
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

// ============================================================
// FILE: frontend/src/pages/admin/AdminOrderDetailPage.tsx
// PURPOSE: One order for staff: customer, items, address, history,
// and the button for the next fulfilment step.
// ============================================================

import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { advanceAdminOrder, getAdminOrder, NEXT_STAFF_STEP, type AdminOrderDetail } from "../../api/admin";
import { ApiError } from "../../api/http";
import { formatOrderMoney, ORDER_STATUS_LABELS } from "../../api/orders";
import { countryName } from "../../utils/country";
import { usePageTitle } from "../../utils/usePageTitle";
import "./admin.css";

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

function OrderDetail({ orderNumber }: { orderNumber: string }) {
  const navigate = useNavigate();
  const [order, setOrder] = useState<AdminOrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Bumped after a change to load the order again.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await getAdminOrder(orderNumber);
        if (!cancelled) {
          setOrder(loaded);
          setError(null);
        }
      } catch (caught) {
        if (cancelled) return;
        // Staff session ended (signed out elsewhere, expired, disabled).
        if (caught instanceof ApiError && caught.status === 401) {
          navigate("/admin/login", { replace: true });
          return;
        }
        setError(
          caught instanceof ApiError && caught.status === 404
            ? "Order not found."
            : caught instanceof Error
              ? caught.message
              : "Unable to load this order.",
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orderNumber, reloadKey, navigate]);

  async function handleAdvance() {
    if (!order) return;
    const next = NEXT_STAFF_STEP[order.status];
    if (!next) return;
    setIsSaving(true);
    setActionError(null);
    try {
      await advanceAdminOrder(order.orderNumber, next.status);
    } catch (caught) {
      // 409 = someone else moved it first; reload shows the new state.
      setActionError(caught instanceof Error ? caught.message : "Unable to update this order.");
    } finally {
      setReloadKey((key) => key + 1);
      setIsSaving(false);
    }
  }

  if (error) {
    return (
      <main className="lc-admin">
        <Link to="/admin/orders">← All orders</Link>
        <p role="alert" className="lc-admin-error">{error}</p>
      </main>
    );
  }
  if (!order) {
    return (
      <main className="lc-admin">
        <p role="status">Loading order...</p>
      </main>
    );
  }

  const next = NEXT_STAFF_STEP[order.status];

  return (
    <main className="lc-admin">
      <Link to="/admin/orders">← All orders</Link>
      <p className="lc-admin-eyebrow">Staff · Order</p>
      <h1>{order.orderNumber}</h1>

      <section className="lc-admin-summary" aria-label="Status">
        <div>
          <span className={`lc-admin-status lc-admin-status--${order.status.toLowerCase()}`}>
            {ORDER_STATUS_LABELS[order.status]}
          </span>
          <p className="lc-admin-muted">
            Placed {formatDate(order.createdAt)}
            {order.paidAt ? ` · Paid ${formatDate(order.paidAt)}` : ""}
          </p>
        </div>
        {next ? (
          <button type="button" className="lc-admin-button" onClick={() => void handleAdvance()} disabled={isSaving}>
            {isSaving ? "Saving..." : next.label}
          </button>
        ) : (
          <p className="lc-admin-muted">
            {order.status === "PENDING_PAYMENT"
              ? "Waiting for payment. Nothing to do yet."
              : order.status === "DELIVERED"
                ? "Delivered. Nothing left to do."
                : "Cancelled. Nothing to do."}
          </p>
        )}
      </section>
      {actionError && (
        <p role="alert" className="lc-admin-error">
          {actionError}
        </p>
      )}

      <div className="lc-admin-grid">
        <section aria-labelledby="lc-admin-customer">
          <h2 id="lc-admin-customer">Customer</h2>
          <p>
            {order.customer.displayName ?? "—"}
            <br />
            <a href={`mailto:${order.customer.email}`}>{order.customer.email}</a>
          </p>
          <h2>Deliver to</h2>
          <address>
            {order.shippingRecipientName}
            <br />
            {order.shippingLine1}
            {order.shippingLine2 && (
              <>
                <br />
                {order.shippingLine2}
              </>
            )}
            <br />
            {[order.shippingCity, order.shippingRegion, order.shippingPostalCode].filter(Boolean).join(", ")}
            <br />
            {countryName(order.shippingCountryCode)}
            {order.shippingPhone && (
              <>
                <br />
                {order.shippingPhone}
              </>
            )}
          </address>
        </section>

        <section aria-labelledby="lc-admin-items">
          <h2 id="lc-admin-items">Items</h2>
          <ul className="lc-admin-items">
            {order.items.map((item) => (
              <li key={item.sku}>
                <span>
                  <strong>{item.productName}</strong>
                  <span className="lc-admin-muted">
                    {item.sku} · {item.quantity} × {formatOrderMoney(item.unitPriceAmount, order.currency)}
                  </span>
                </span>
                <span>{formatOrderMoney(item.lineTotalAmount, order.currency)}</span>
              </li>
            ))}
          </ul>
          <p className="lc-admin-total">
            Total <strong>{formatOrderMoney(order.totalAmount, order.currency)}</strong>
          </p>
        </section>
      </div>

      <section aria-labelledby="lc-admin-history">
        <h2 id="lc-admin-history">History</h2>
        {order.history.length === 0 ? (
          <p className="lc-admin-muted">No staff changes yet.</p>
        ) : (
          <ol className="lc-admin-history">
            {order.history.map((change) => (
              <li key={change.changedAt + change.toStatus}>
                <strong>{ORDER_STATUS_LABELS[change.toStatus]}</strong>
                <span className="lc-admin-muted">
                  {formatDate(change.changedAt)} · {change.changedBy}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}

export default function AdminOrderDetailPage() {
  const { orderNumber = "" } = useParams();
  usePageTitle(`${orderNumber} · Staff`);
  return <OrderDetail orderNumber={orderNumber} />;
}

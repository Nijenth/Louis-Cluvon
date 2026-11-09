// ============================================================
// FILE: frontend/src/pages/admin/AdminOrdersPage.tsx
// PURPOSE: Staff list of all orders, filtered by status.
// Filters and page live in the URL (?status=CONFIRMED&page=2).
// ============================================================

import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { getAdminOrders, type AdminOrderPage } from "../../api/admin";
import { ApiError } from "../../api/http";
import { formatOrderMoney, ORDER_STATUS_LABELS, type OrderStatus } from "../../api/orders";
import { usePageTitle } from "../../utils/usePageTitle";
import "./admin.css";

const FILTERS: Array<{ status: OrderStatus | null; label: string }> = [
  { status: null, label: "All" },
  { status: "CONFIRMED", label: "To process" },
  { status: "PROCESSING", label: "Processing" },
  { status: "SHIPPED", label: "Shipped" },
  { status: "DELIVERED", label: "Delivered" },
  { status: "PENDING_PAYMENT", label: "Awaiting payment" },
  { status: "CANCELLED", label: "Cancelled" },
];

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

export default function AdminOrdersPage() {
  usePageTitle("Orders · Staff");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requested = searchParams.get("status");
  const status = FILTERS.find((f) => f.status === requested)?.status ?? null;
  const page = Math.max(1, Number(searchParams.get("page")) || 1);

  const [data, setData] = useState<AdminOrderPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setData(null);
      setError(null);
      try {
        const result = await getAdminOrders({ status: status ?? undefined, page });
        if (!cancelled) setData(result);
      } catch (caught) {
        if (cancelled) return;
        // Staff session ended (signed out elsewhere, expired, disabled).
        if (caught instanceof ApiError && caught.status === 401) {
          navigate("/admin/login", { replace: true });
          return;
        }
        setError(caught instanceof Error ? caught.message : "Unable to load orders.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, page, navigate]);

  const filterLink = (s: OrderStatus | null) => (s ? `/admin/orders?status=${s}` : "/admin/orders");
  const pageLink = (p: number) => `/admin/orders?${new URLSearchParams({ ...(status ? { status } : {}), page: String(p) })}`;
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <main className="lc-admin">
      <p className="lc-admin-eyebrow">Staff</p>
      <h1>Orders</h1>

      <nav aria-label="Order status">
        <ul className="lc-admin-tabs">
          {FILTERS.map((f) => (
            <li key={f.label}>
              <Link to={filterLink(f.status)} aria-current={f.status === status ? "page" : undefined}>
                {f.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {error ? (
        <p role="alert" className="lc-admin-error">{error}</p>
      ) : !data ? (
        <p role="status">Loading orders...</p>
      ) : data.orders.length === 0 ? (
        <p className="lc-admin-empty">No orders here.</p>
      ) : (
        <>
          <div className="lc-admin-table-wrap">
            <table className="lc-admin-table">
              <caption className="lc-visually-hidden">
                {data.total} orders, page {data.page} of {lastPage}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Placed</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Items</th>
                  <th scope="col">Total</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map((order) => (
                  <tr key={order.orderNumber}>
                    <td>
                      <Link to={`/admin/orders/${order.orderNumber}`}>{order.orderNumber}</Link>
                    </td>
                    <td>{formatDate(order.createdAt)}</td>
                    <td>
                      {order.shippingRecipientName}
                      <span className="lc-admin-muted">{order.customerEmail}</span>
                    </td>
                    <td>{order.itemCount}</td>
                    <td>{formatOrderMoney(order.totalAmount, order.currency)}</td>
                    <td>
                      <span className={`lc-admin-status lc-admin-status--${order.status.toLowerCase()}`}>
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {lastPage > 1 && (
            <nav className="lc-admin-pages" aria-label="Pages">
              {page > 1 ? <Link to={pageLink(page - 1)}>← Newer</Link> : <span />}
              <span>
                Page {page} of {lastPage}
              </span>
              {page < lastPage ? <Link to={pageLink(page + 1)}>Older →</Link> : <span />}
            </nav>
          )}
        </>
      )}
    </main>
  );
}

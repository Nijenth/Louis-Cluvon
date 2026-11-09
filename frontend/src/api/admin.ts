// ============================================================
// FILE: frontend/src/api/admin.ts
// PURPOSE: Browser functions for the staff dashboard.
//
// Staff sign in separately from customers (their own cookie, only
// sent to /api/admin). The API checks the staff session on every
// call; these functions just send requests and surface ApiError
// (401 = not signed in as staff, 404, 409).
// ============================================================

import { readJsonResponse } from "./http";
import type { OrderItem, OrderStatus } from "./orders";

export type StaffMember = { email: string; displayName: string | null };

// The signed-in staff member, or null when not signed in as staff.
export async function getStaffMember(): Promise<StaffMember | null> {
  const response = await fetch("/api/admin/auth/me", { credentials: "same-origin", cache: "no-store" });
  if (response.status === 401) return null;
  const data = await readJsonResponse<{ staff: StaffMember }>(response, "Unable to check your staff session.");
  return data.staff;
}

export async function staffSignIn(credentials: { email: string; password: string }): Promise<StaffMember> {
  const response = await fetch("/api/admin/auth/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  const data = await readJsonResponse<{ staff: StaffMember }>(response, "Unable to sign in.");
  return data.staff;
}

export async function staffSignOut(): Promise<void> {
  const response = await fetch("/api/admin/auth/logout", { method: "POST", credentials: "same-origin" });
  await readJsonResponse<unknown>(response, "Unable to sign out.");
}

export type AdminOrderSummary = {
  orderNumber: string;
  status: OrderStatus;
  currency: string;
  totalAmount: number;
  createdAt: string;
  paidAt: string | null;
  shippingRecipientName: string;
  shippingCountryCode: string;
  customerEmail: string;
  itemCount: number;
};

export type AdminOrderPage = {
  page: number;
  pageSize: number;
  total: number;
  orders: AdminOrderSummary[];
};

export type AdminOrderDetail = {
  orderNumber: string;
  status: OrderStatus;
  currency: string;
  subtotalAmount: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  createdAt: string;
  paidAt: string | null;
  reservationExpiresAt: string | null;
  shippingRecipientName: string;
  shippingPhone: string | null;
  shippingLine1: string;
  shippingLine2: string | null;
  shippingCity: string;
  shippingRegion: string | null;
  shippingPostalCode: string;
  shippingCountryCode: string;
  customer: { email: string; displayName: string | null };
  items: OrderItem[];
  history: Array<{ fromStatus: OrderStatus; toStatus: OrderStatus; changedAt: string; changedBy: string }>;
};

// The one step staff can take from each status, if any.
export const NEXT_STAFF_STEP: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  CONFIRMED: { status: "PROCESSING", label: "Mark as processing" },
  PROCESSING: { status: "SHIPPED", label: "Mark as shipped" },
  SHIPPED: { status: "DELIVERED", label: "Mark as delivered" },
};

export async function getAdminOrders(filter: { status?: OrderStatus; page?: number }): Promise<AdminOrderPage> {
  const query = new URLSearchParams();
  if (filter.status) query.set("status", filter.status);
  if (filter.page && filter.page > 1) query.set("page", String(filter.page));
  const response = await fetch(`/api/admin/orders${query.size ? `?${query}` : ""}`, {
    credentials: "same-origin",
    cache: "no-store",
  });
  return readJsonResponse<AdminOrderPage>(response, "Unable to load orders.");
}

export async function getAdminOrder(orderNumber: string): Promise<AdminOrderDetail> {
  const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}`, {
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await readJsonResponse<{ order: AdminOrderDetail }>(response, "Unable to load this order.");
  return data.order;
}

export async function advanceAdminOrder(orderNumber: string, status: OrderStatus): Promise<void> {
  const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/status`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  await readJsonResponse<unknown>(response, "Unable to update this order.");
}

// ============================================================
// FILE: frontend/src/api/orders.ts
// PURPOSE: Browser functions for checkout and order history.
//
// The backend decides prices, stock and totals. These functions
// only send the customer's choices and display what Express returns.
// ============================================================

import { readJsonResponse } from "./http";

export type OrderStatus =
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED";

export type OrderSummary = {
  orderNumber: string;
  status: OrderStatus;
  currency: string;
  totalAmount: number;
  createdAt: string;
};

export type OrderItem = {
  productName: string;
  sku: string;
  selectedOptions: Record<string, string>;
  quantity: number;
  unitPriceAmount: number;
  lineTotalAmount: number;
};

export type OrderDetail = {
  orderNumber: string;
  status: OrderStatus;
  currency: string;
  subtotalAmount: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  reservationExpiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  shippingRecipientName: string;
  shippingLine1: string;
  shippingLine2: string | null;
  shippingCity: string;
  shippingRegion: string | null;
  shippingPostalCode: string;
  shippingCountryCode: string;
  items: OrderItem[];
};

export type PlacedOrder = {
  orderNumber: string;
  status: OrderStatus;
  currency: string;
  totalAmount: number;
  reservationExpiresAt: string | null;
};

// Kept for existing pages: the same as ApiError (see http.ts).
export { ApiError as OrderApiError } from "./http";

async function readOrderResponse<T>(response: Response): Promise<T> {
  return readJsonResponse<T>(response, "Order request failed.");
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Awaiting payment",
  CONFIRMED: "Paid — confirmed",
  PROCESSING: "Processing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

// Creates a pending-payment order from the customer's bag.
// Reuse the same idempotencyKey when retrying the same request,
// so a repeated click or network retry cannot create two orders.
export async function placeOrder(input: {
  addressId: string;
  idempotencyKey: string;
}): Promise<{ order: PlacedOrder; repeated: boolean }> {
  const response = await fetch("/api/orders/checkout", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return readOrderResponse(response);
}

// Asks the backend for a Stripe Checkout page for this order.
// The browser then goes to the returned Stripe URL to pay.
export async function startPayment(orderNumber: string): Promise<{ url: string }> {
  const response = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/payment`, {
    method: "POST",
    credentials: "same-origin",
  });

  return readOrderResponse(response);
}

// Only follow redirects to Stripe's hosted Checkout.
export function isStripeCheckoutUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "checkout.stripe.com";
  } catch {
    return false;
  }
}

export async function getOrders(): Promise<OrderSummary[]> {
  const response = await fetch("/api/orders", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });

  const data = await readOrderResponse<{ orders: OrderSummary[] }>(response);
  return data.orders;
}

export async function getOrder(orderNumber: string): Promise<OrderDetail> {
  const response = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}`, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });

  const data = await readOrderResponse<{ order: OrderDetail }>(response);
  return data.order;
}

export function formatOrderMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(amount / 100);
}

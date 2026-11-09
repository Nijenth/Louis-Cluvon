/**
 * FILE: src/admin/adminOrders.ts
 * PURPOSE: What staff can see and do with orders.
 *
 * FULFILMENT: a paid order moves forward one step at a time:
 *   CONFIRMED -> PROCESSING -> SHIPPED -> DELIVERED
 * Payment (PENDING_PAYMENT -> CONFIRMED) and cancellation stay with
 * Stripe and the reservation job; staff can't set those by hand.
 *
 * CONCURRENCY: staff ask for the status they want ("SHIPPED"). The
 * order row is locked and the change only happens if the order is
 * still at the step just before it. If two people click "Mark as
 * shipped" at once, the second gets a conflict instead of the order
 * jumping to DELIVERED. Lock order: Order only.
 *
 * AUDIT: every change adds an OrderStatusChange row naming the staff
 * member, in the same transaction as the change itself.
 */

import { prisma } from "../db/prisma.js";
import type { OrderStatus } from "../generated/prisma/client.js";

export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const satisfies readonly OrderStatus[];

// The step each staff-set status must come from.
const PREVIOUS_STEP: Partial<Record<OrderStatus, OrderStatus>> = {
  PROCESSING: "CONFIRMED",
  SHIPPED: "PROCESSING",
  DELIVERED: "SHIPPED",
};

export const PAGE_SIZE = 25;

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && (ORDER_STATUSES as readonly string[]).includes(value);
}

export function isStaffSettableStatus(value: unknown): value is OrderStatus {
  return isOrderStatus(value) && PREVIOUS_STEP[value] !== undefined;
}

export async function listOrders(filter: { status?: OrderStatus; page: number }) {
  const where = filter.status ? { status: filter.status } : {};
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (filter.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        orderNumber: true,
        status: true,
        currency: true,
        totalAmount: true,
        createdAt: true,
        paidAt: true,
        shippingRecipientName: true,
        shippingCountryCode: true,
        user: { select: { email: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);

  return {
    page: filter.page,
    pageSize: PAGE_SIZE,
    total,
    orders: orders.map(({ user, _count, ...order }) => ({
      ...order,
      customerEmail: user.email,
      itemCount: _count.items,
    })),
  };
}

export async function getOrderForStaff(orderNumber: string) {
  const order = await prisma.order.findUnique({
    where: { orderNumber },
    select: {
      orderNumber: true,
      status: true,
      currency: true,
      subtotalAmount: true,
      shippingAmount: true,
      taxAmount: true,
      totalAmount: true,
      createdAt: true,
      paidAt: true,
      reservationExpiresAt: true,
      shippingRecipientName: true,
      shippingPhone: true,
      shippingLine1: true,
      shippingLine2: true,
      shippingCity: true,
      shippingRegion: true,
      shippingPostalCode: true,
      shippingCountryCode: true,
      user: { select: { email: true, displayName: true } },
      items: {
        orderBy: { productName: "asc" },
        select: {
          productName: true,
          sku: true,
          selectedOptions: true,
          quantity: true,
          unitPriceAmount: true,
          lineTotalAmount: true,
        },
      },
      statusChanges: {
        orderBy: { createdAt: "asc" },
        select: {
          fromStatus: true,
          toStatus: true,
          createdAt: true,
          changedBy: { select: { email: true } },
        },
      },
    },
  });
  if (!order) {
    return null;
  }

  const { user, statusChanges, ...rest } = order;
  return {
    ...rest,
    customer: { email: user.email, displayName: user.displayName },
    history: statusChanges.map((change) => ({
      fromStatus: change.fromStatus,
      toStatus: change.toStatus,
      changedAt: change.createdAt,
      changedBy: change.changedBy.email,
    })),
  };
}

export type AdvanceResult =
  | { ok: true; status: OrderStatus }
  | { ok: false; httpStatus: 404 | 409; error: string };

export async function advanceOrderStatus(input: {
  orderNumber: string;
  to: OrderStatus;
  staffUserId: string;
}): Promise<AdvanceResult> {
  const from = PREVIOUS_STEP[input.to];
  if (!from) {
    return { ok: false, httpStatus: 409, error: "Staff can't set that status." };
  }

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string; status: OrderStatus }>>`
      SELECT "id", "status"::text AS "status"
      FROM "Order"
      WHERE "orderNumber" = ${input.orderNumber}
      FOR UPDATE
    `;
    const order = locked[0];
    if (!order) {
      return { ok: false, httpStatus: 404, error: "Order not found." } as const;
    }
    if (order.status !== from) {
      return {
        ok: false,
        httpStatus: 409,
        error: `This order is ${order.status} now, so it can't be marked ${input.to}. Refresh and try again.`,
      } as const;
    }

    await tx.order.update({ where: { id: order.id }, data: { status: input.to } });
    await tx.orderStatusChange.create({
      data: {
        orderId: order.id,
        fromStatus: from,
        toStatus: input.to,
        changedById: input.staffUserId,
        createdAt: new Date(),
      },
    });
    return { ok: true, status: input.to } as const;
  });
}

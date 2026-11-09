/**
 * FILE: src/routes/admin.ts
 * PURPOSE: HTTP layer for the staff dashboard.
 *
 *   POST  /api/admin/auth/login                  staff sign-in, sets the lc_staff cookie
 *   GET   /api/admin/auth/me                     the signed-in staff member
 *   POST  /api/admin/auth/logout                 end the staff session
 *   GET   /api/admin/orders                      ?status=CONFIRMED&page=1
 *   GET   /api/admin/orders/:orderNumber         details + status history
 *   PATCH /api/admin/orders/:orderNumber/status  { status: "SHIPPED" }
 *
 * Everything after sign-in needs a staff session (requireStaff);
 * customer sessions are never accepted here. Every response is
 * no-store, since it includes customers' personal data. Sign-in,
 * sign-out and changes also need the storefront origin. Rules live
 * in src/admin/staffAuth.ts and src/admin/adminOrders.ts.
 */

import { Router, type Request, type Response } from "express";

import {
  advanceOrderStatus,
  getOrderForStaff,
  isOrderStatus,
  isStaffSettableStatus,
  listOrders,
} from "../admin/adminOrders.js";
import {
  getStaffMember,
  readStaffToken,
  revokeStaffSession,
  signInStaff,
  STAFF_COOKIE,
  staffCookieMaxAge,
  staffCookieOptions,
} from "../admin/staffAuth.js";
import { parseCredentials } from "../auth/customerAuth.js";
import { staffLoginLimiter } from "../http/rateLimits.js";
import { requireStaff } from "../http/requireStaff.js";
import { requireStorefrontOrigin } from "../http/requireStorefrontOrigin.js";

const router = Router();

const ORDER_NUMBER_PATTERN = /^LC-[0-9A-F]{16}$/;

router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// ------------------------------------------------------------
// Staff sign-in (before requireStaff)
// ------------------------------------------------------------

router.post("/auth/login", staffLoginLimiter, requireStorefrontOrigin, async (req, res) => {
  if (!req.is("application/json")) {
    res.status(415).json({ error: "JSON request required." });
    return;
  }
  const body: unknown = req.body;
  const parsed =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? parseCredentials(body as Record<string, unknown>)
      : ({ ok: false, error: "Email and password are required." } as const);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const result = await signInStaff(parsed.value);
  if (!result) {
    // Same answer for an unknown email, a wrong password and a
    // disabled account.
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }

  res.cookie(STAFF_COOKIE, result.sessionToken, { ...staffCookieOptions(), maxAge: staffCookieMaxAge() });
  res.status(200).json({ staff: { email: result.staff.email, displayName: result.staff.displayName } });
});

router.get("/auth/me", async (req, res) => {
  const token = readStaffToken(req);
  const staff = token ? await getStaffMember(token) : null;
  if (!staff) {
    res.status(401).json({ error: "Staff sign-in required." });
    return;
  }
  res.status(200).json({ staff: { email: staff.email, displayName: staff.displayName } });
});

router.post("/auth/logout", requireStorefrontOrigin, async (req, res) => {
  const token = readStaffToken(req);
  if (token) {
    await revokeStaffSession(token);
  }
  res.clearCookie(STAFF_COOKIE, staffCookieOptions());
  res.status(200).json({ message: "Signed out." });
});

// ------------------------------------------------------------
// Everything below needs a staff session
// ------------------------------------------------------------

router.use(requireStaff);

function readOrderNumber(req: Request, res: Response): string | null {
  const { orderNumber } = req.params;
  if (typeof orderNumber !== "string" || !ORDER_NUMBER_PATTERN.test(orderNumber)) {
    res.status(404).json({ error: "Order not found." });
    return null;
  }
  return orderNumber;
}

router.get("/orders", async (req, res) => {
  const { status, page } = req.query;
  if (status !== undefined && !isOrderStatus(status)) {
    res.status(400).json({ error: "Unknown order status." });
    return;
  }
  const pageNumber = page === undefined ? 1 : Number(page);
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 10_000) {
    res.status(400).json({ error: "Invalid page." });
    return;
  }

  res.status(200).json(await listOrders({ status, page: pageNumber }));
});

router.get("/orders/:orderNumber", async (req, res) => {
  const orderNumber = readOrderNumber(req, res);
  if (!orderNumber) return;

  const order = await getOrderForStaff(orderNumber);
  if (!order) {
    res.status(404).json({ error: "Order not found." });
    return;
  }
  res.status(200).json({ order });
});

router.patch("/orders/:orderNumber/status", requireStorefrontOrigin, async (req, res) => {
  const orderNumber = readOrderNumber(req, res);
  if (!orderNumber) return;

  const body: unknown = req.body;
  const status = typeof body === "object" && body !== null && "status" in body ? body.status : undefined;
  if (!isStaffSettableStatus(status)) {
    res.status(400).json({ error: "Status must be PROCESSING, SHIPPED or DELIVERED." });
    return;
  }

  const result = await advanceOrderStatus({
    orderNumber,
    to: status,
    staffUserId: res.locals.staffUserId as string,
  });
  if (!result.ok) {
    res.status(result.httpStatus).json({ error: result.error });
    return;
  }
  res.status(200).json({ orderNumber, status: result.status });
});

export default router;

/**
 * FILE: src/http/requireStaff.ts
 * PURPOSE: Only signed-in staff reach the dashboard API.
 *
 * Reads the staff session cookie (lc_staff), never the customer one,
 * and checks it against the database on every request, so signing
 * out, a password reset or a disabled account takes effect at once.
 * The staff member's id is passed on in res.locals.staffUserId for
 * audit records.
 */

import type { NextFunction, Request, Response } from "express";

import { getStaffMember, readStaffToken } from "../admin/staffAuth.js";

export async function requireStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = readStaffToken(req);
  const staff = token ? await getStaffMember(token) : null;
  if (!staff) {
    res.status(401).json({ error: "Staff sign-in required." });
    return;
  }
  res.locals.staffUserId = staff.id;
  next();
}

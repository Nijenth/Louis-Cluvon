/**
 * FILE: src/admin/staffAuth.ts
 * PURPOSE: Staff accounts and sessions, kept apart from customers.
 *
 * SEPARATE FROM CUSTOMERS: staff live in StaffUser, sign in at
 * /admin/login and get their own cookie (lc_staff). That cookie is
 * only sent to /api/admin, and customer routes only read lc_auth, so
 * a staff session can't shop and a customer can't reach the dashboard.
 *
 * SESSIONS: same design as customer sessions (src/auth/customerAuth.ts):
 * a random 64-hex-character token in an HttpOnly cookie, only its
 * SHA-256 hash in the database. Staff sessions last 12 hours and use
 * SameSite=Strict, since the dashboard is never reached from links
 * on other sites.
 *
 * ACCOUNTS: created, reset and disabled from the command line only
 * (src/scripts/staff.ts). Disabling an account or resetting its
 * password ends its sessions at once.
 */

import { createHash, randomBytes } from "node:crypto";
import * as argon2 from "argon2";
import type { CookieOptions, Request } from "express";

import type { Credentials } from "../auth/customerAuth.js";
import { prisma } from "../db/prisma.js";
import { runtimeEnvironment } from "../runtimeEnvironment.js";

export const STAFF_COOKIE = "lc_staff";
const STAFF_SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

export type StaffMember = { id: string; email: string; displayName: string | null };

const STAFF_SELECT = { id: true, email: true, displayName: true } as const;

// ------------------------------------------------------------
// Session cookie
// ------------------------------------------------------------

// Same options for setting and clearing, or the browser keeps it.
export function staffCookieOptions(): CookieOptions {
  return { httpOnly: true, sameSite: "strict", secure: runtimeEnvironment.secureCookies, path: "/api/admin" };
}

export function staffCookieMaxAge(): number {
  return STAFF_SESSION_LIFETIME_MS;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function readStaffToken(req: Request): string | null {
  const token: unknown = req.cookies?.[STAFF_COOKIE];
  return typeof token === "string" && TOKEN_PATTERN.test(token) ? token : null;
}

// ------------------------------------------------------------
// Sign in / out
// ------------------------------------------------------------

// Checking a password against a throwaway hash for unknown emails
// makes them take as long as a wrong password (see customerAuth.ts).
let unknownEmailHash: Promise<string> | undefined;

async function verifyUnknownEmail(password: string): Promise<void> {
  unknownEmailHash ??= argon2.hash(randomBytes(32).toString("hex"), { type: argon2.argon2id });
  await argon2.verify(await unknownEmailHash, password);
}

// The staff member and a new session token, or null. Unknown email,
// wrong password and disabled account all look the same.
export async function signInStaff(credentials: Credentials) {
  const staff = await prisma.staffUser.findUnique({
    where: { email: credentials.email },
    select: { ...STAFF_SELECT, passwordHash: true, disabledAt: true },
  });
  if (!staff) {
    await verifyUnknownEmail(credentials.password);
    return null;
  }
  const passwordMatches = await argon2.verify(staff.passwordHash, credentials.password);
  if (!passwordMatches || staff.disabledAt !== null) {
    return null;
  }

  const sessionToken = randomBytes(32).toString("hex");
  await prisma.staffSession.create({
    data: {
      staffUserId: staff.id,
      tokenHash: hashToken(sessionToken),
      expiresAt: new Date(Date.now() + STAFF_SESSION_LIFETIME_MS),
    },
  });
  const member: StaffMember = { id: staff.id, email: staff.email, displayName: staff.displayName };
  return { sessionToken, staff: member };
}

// The signed-in staff member, or null if the session is expired,
// revoked, or the account has been disabled since.
export async function getStaffMember(sessionToken: string): Promise<StaffMember | null> {
  const session = await prisma.staffSession.findUnique({
    where: { tokenHash: hashToken(sessionToken) },
    select: {
      expiresAt: true,
      revokedAt: true,
      staffUser: { select: { ...STAFF_SELECT, disabledAt: true } },
    },
  });
  if (
    !session ||
    session.expiresAt <= new Date() ||
    session.revokedAt !== null ||
    session.staffUser.disabledAt !== null
  ) {
    return null;
  }
  const { disabledAt: _disabledAt, ...member } = session.staffUser;
  return member;
}

export async function revokeStaffSession(sessionToken: string): Promise<void> {
  await prisma.staffSession.updateMany({
    where: { tokenHash: hashToken(sessionToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

// ------------------------------------------------------------
// Account management (command line only)
// ------------------------------------------------------------

// 16 random URL-safe characters; shown once, never stored.
function generatePassword(): string {
  return randomBytes(12).toString("base64url");
}

function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

// Stored lower-case, as sign-in looks them up (parseCredentials).
export function normalizeStaffEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Returns the new account's one-time password, or null if the email
// is already a staff account.
export async function createStaffAccount(input: {
  email: string;
  displayName: string | null;
  password?: string;
}): Promise<{ password: string } | null> {
  const password = input.password ?? generatePassword();
  try {
    await prisma.staffUser.create({
      data: {
        email: normalizeStaffEmail(input.email),
        displayName: input.displayName,
        passwordHash: await hashPassword(password),
      },
    });
  } catch (error: unknown) {
    // P2002 = unique constraint: this email already has a staff account.
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return null;
    }
    throw error;
  }
  return { password };
}

async function revokeAllSessions(staffUserId: string, now: Date) {
  await prisma.staffSession.updateMany({
    where: { staffUserId, revokedAt: null },
    data: { revokedAt: now },
  });
}

// Sets a new password (shown once) and signs the account out
// everywhere. Returns null for an unknown email.
export async function resetStaffPassword(email: string): Promise<{ password: string } | null> {
  const staff = await prisma.staffUser.findUnique({
    where: { email: normalizeStaffEmail(email) },
    select: { id: true },
  });
  if (!staff) return null;

  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  await prisma.staffUser.update({ where: { id: staff.id }, data: { passwordHash } });
  await revokeAllSessions(staff.id, new Date());
  return { password };
}

// Disabling also ends every session at once.
export async function setStaffDisabled(email: string, disabled: boolean): Promise<"updated" | "not_found"> {
  const staff = await prisma.staffUser.findUnique({
    where: { email: normalizeStaffEmail(email) },
    select: { id: true },
  });
  if (!staff) return "not_found";

  const now = new Date();
  await prisma.staffUser.update({ where: { id: staff.id }, data: { disabledAt: disabled ? now : null } });
  if (disabled) {
    await revokeAllSessions(staff.id, now);
  }
  return "updated";
}

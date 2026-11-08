/**
 * FILE: src/auth/customerAuth.ts
 * PURPOSE: Registering, signing in and signing out customers.
 *
 * PASSWORDS: stored only as Argon2id hashes, never logged or returned.
 *
 * SESSIONS: signing in creates a random 64-hex-character token sent in
 * the HttpOnly `lc_auth` cookie (path /api, 7 days). PostgreSQL keeps
 * only its SHA-256 hash, so a database leak can't be used to sign in.
 * Signing out revokes the session row as well as clearing the cookie.
 *
 * ACCOUNT PRIVACY: a wrong password and an unknown email get the same
 * answer and take the same time (see verifyUnknownEmail).
 */

import { createHash, randomBytes } from "node:crypto";
import * as argon2 from "argon2";
import type { CookieOptions, Request } from "express";

import { prisma } from "../db/prisma.js";
import { runtimeEnvironment } from "../runtimeEnvironment.js";

export const SESSION_COOKIE = "lc_auth";
const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const PUBLIC_USER_SELECT = { id: true, email: true, displayName: true } as const;

// ------------------------------------------------------------
// Session cookie
// ------------------------------------------------------------

// Same options for setting and clearing, or the browser keeps it.
export function sessionCookieOptions(): CookieOptions {
  return { httpOnly: true, sameSite: "lax", secure: runtimeEnvironment.secureCookies, path: "/api" };
}

export function sessionCookieMaxAge(): number {
  return SESSION_LIFETIME_MS;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// The raw session token from the cookie, or null when absent or malformed.
export function readSessionToken(req: Request): string | null {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  return typeof token === "string" && TOKEN_PATTERN.test(token) ? token : null;
}

// ------------------------------------------------------------
// Registration
// ------------------------------------------------------------

export type Registration = { email: string; password: string; displayName: string | null };

export function parseRegistration(data: Record<string, unknown>): Parsed<Registration> {
  const { email, password, displayName } = data;
  if (typeof email !== "string") {
    return { ok: false, error: "A valid email address is required." };
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
    return { ok: false, error: "A valid email address is required." };
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 128) {
    return { ok: false, error: "Password must contain 12 to 128 characters." };
  }
  if (displayName !== undefined && displayName !== null && typeof displayName !== "string") {
    return { ok: false, error: "Invalid display name." };
  }
  const name = typeof displayName === "string" ? displayName.trim() : "";
  if (name.length > 80) {
    return { ok: false, error: "Display name is too long." };
  }
  return { ok: true, value: { email: normalizedEmail, password, displayName: name || null } };
}

// Returns null when the email is already registered.
export async function registerCustomer(registration: Registration) {
  const passwordHash = await argon2.hash(registration.password, { type: argon2.argon2id });
  try {
    return await prisma.user.create({
      data: { email: registration.email, passwordHash, displayName: registration.displayName },
      select: { ...PUBLIC_USER_SELECT, createdAt: true },
    });
  } catch (error: unknown) {
    // P2002 = unique constraint: this email already has an account.
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return null;
    }
    throw error;
  }
}

// ------------------------------------------------------------
// Sign in / out
// ------------------------------------------------------------

export type Credentials = { email: string; password: string };

export function parseCredentials(data: Record<string, unknown>): Parsed<Credentials> {
  const { email, password } = data;
  if (typeof email !== "string" || typeof password !== "string") {
    return { ok: false, error: "Email and password are required." };
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.length === 0 || normalizedEmail.length > 254 || password.length === 0 || password.length > 128) {
    return { ok: false, error: "Invalid login credentials." };
  }
  return { ok: true, value: { email: normalizedEmail, password } };
}

// A throwaway hash made once with the same Argon2id settings as real
// ones. Checking a password against it for unknown emails makes them
// take as long as a wrong password, so timing can't reveal accounts.
let unknownEmailHash: Promise<string> | undefined;

async function verifyUnknownEmail(password: string): Promise<void> {
  unknownEmailHash ??= argon2.hash(randomBytes(32).toString("hex"), { type: argon2.argon2id });
  await argon2.verify(await unknownEmailHash, password);
}

// Returns the customer and a new session token, or null for wrong
// credentials (unknown email or wrong password alike).
export async function signIn(credentials: Credentials) {
  const customer = await prisma.user.findUnique({
    where: { email: credentials.email },
    select: { ...PUBLIC_USER_SELECT, passwordHash: true },
  });
  if (!customer) {
    await verifyUnknownEmail(credentials.password);
    return null;
  }
  if (!(await argon2.verify(customer.passwordHash, credentials.password))) {
    return null;
  }

  const sessionToken = randomBytes(32).toString("hex");
  await prisma.authSession.create({
    data: {
      userId: customer.id,
      tokenHash: hashToken(sessionToken),
      expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS),
    },
  });
  return {
    sessionToken,
    user: { id: customer.id, email: customer.email, displayName: customer.displayName },
  };
}

// The signed-in customer for a token, or null if expired or revoked.
export async function getSessionUser(sessionToken: string) {
  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashToken(sessionToken) },
    select: { expiresAt: true, revokedAt: true, user: { select: PUBLIC_USER_SELECT } },
  });
  if (!session || session.expiresAt <= new Date() || session.revokedAt !== null) {
    return null;
  }
  return session.user;
}

export async function revokeSession(sessionToken: string): Promise<void> {
  await prisma.authSession.updateMany({
    where: { tokenHash: hashToken(sessionToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * FILE: src/cart/guestCartToken.ts
 * PURPOSE: The guest bag's secret cookie.
 *
 * A guest bag is found by a random 64-hex-character token kept in an
 * HttpOnly cookie. PostgreSQL stores only its SHA-256 hash, so a
 * database leak can't be used to open someone's bag.
 */

import { createHash, randomBytes } from "node:crypto";
import type { CookieOptions, Request } from "express";

import { runtimeEnvironment } from "../runtimeEnvironment.js";

export const GUEST_CART_COOKIE = "lc_guest_cart";
export const GUEST_CART_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

// The raw token from the request cookie, or null when absent or malformed.
export function readGuestToken(req: Request): string | null {
  const token: unknown = req.cookies?.[GUEST_CART_COOKIE];
  return typeof token === "string" && TOKEN_PATTERN.test(token) ? token : null;
}

export function hashGuestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newGuestToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("hex");
  return { token, hash: hashGuestToken(token) };
}

// Same options for setting and clearing, or browsers keep the old cookie.
export function guestCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: runtimeEnvironment.secureCookies,
    path: "/api/cart",
  };
}

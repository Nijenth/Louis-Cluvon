/**
 * FILE: src/http/rateLimits.ts
 * PURPOSE: Per-IP limits for the expensive customer actions.
 *
 * Sign-up and sign-in are limited against password guessing and
 * account spam. Checkout reserves stock and payment creates Stripe
 * sessions, so both are limited to stop a script from tying up
 * inventory or spamming the payment provider. Limits are generous
 * for real customers.
 *
 * Counters live in memory, per server process: running several API
 * servers needs a shared store. Behind a proxy or load balancer,
 * set TRUST_PROXY so the limits see each visitor's real IP.
 */

import rateLimit from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const registerLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many registration attempts. Please try later." },
});

export const loginLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please try again later." },
});

// Staff sign-in has its own counter, so shoppers' failed sign-ins
// can't lock staff out and the other way round.
export const staffLoginLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Please try again later." },
});

export const checkoutLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many checkout attempts. Please wait a few minutes." },
});

export const paymentLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many payment attempts. Please wait a few minutes." },
});

// Newsletter sign-up and opt-out write to the database without a
// session, so keep them tight: a person needs one or two tries.
export const newsletterLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many requests. Please wait a few minutes." },
});

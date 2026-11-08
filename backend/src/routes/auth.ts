/**
 * FILE: src/routes/auth.ts
 * PURPOSE: HTTP layer for customer accounts and sessions.
 *
 *   POST /api/auth/register  create an account   { email, password, displayName? }
 *   POST /api/auth/login     sign in, sets the lc_auth cookie
 *   GET  /api/auth/me        the signed-in customer
 *   POST /api/auth/logout    revoke the session and clear the cookie
 *
 * Sign-up and sign-in are rate-limited (http/rateLimits.ts). The rules
 * live in src/auth/customerAuth.ts. Unexpected errors go to the central
 * error handler (app.ts).
 */

import { Router, type Request, type Response } from "express";

import {
  getSessionUser,
  parseCredentials,
  parseRegistration,
  readSessionToken,
  registerCustomer,
  revokeSession,
  SESSION_COOKIE,
  sessionCookieMaxAge,
  sessionCookieOptions,
  signIn,
} from "../auth/customerAuth.js";
import { loginLimiter, registerLimiter } from "../http/rateLimits.js";
import { requireStorefrontOrigin } from "../http/requireStorefrontOrigin.js";

const router = Router();

function readObject(req: Request, res: Response, error: string): Record<string, unknown> | null {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    res.status(400).json({ error });
    return null;
  }
  return body as Record<string, unknown>;
}

router.post("/register", registerLimiter, requireStorefrontOrigin, async (req, res) => {
  const body = readObject(req, res, "Invalid registration data.");
  if (!body) return;

  const parsed = parseRegistration(body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const user = await registerCustomer(parsed.value);
  if (!user) {
    // Vague on purpose, though it still tells the caller the email is
    // taken: a common sign-up trade-off, limited by registerLimiter.
    res.status(409).json({ error: "Unable to register with this email." });
    return;
  }
  res.status(201).json({ message: "Customer account created successfully.", user });
});

router.post("/login", loginLimiter, requireStorefrontOrigin, async (req, res) => {
  if (!req.is("application/json")) {
    res.status(415).json({ error: "JSON request required." });
    return;
  }
  const body = readObject(req, res, "Invalid login request.");
  if (!body) return;

  const parsed = parseCredentials(body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const result = await signIn(parsed.value);
  if (!result) {
    // Same answer for an unknown email and a wrong password.
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }

  res.cookie(SESSION_COOKIE, result.sessionToken, { ...sessionCookieOptions(), maxAge: sessionCookieMaxAge() });
  res.status(200).json({ message: "Login successful.", user: result.user });
});

router.get("/me", async (req, res) => {
  res.set("Cache-Control", "no-store");

  const token = readSessionToken(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const user = await getSessionUser(token);
  if (!user) {
    res.status(401).json({ error: "Invalid or expired session." });
    return;
  }
  res.status(200).json({ authenticated: true, user });
});

router.post("/logout", requireStorefrontOrigin, async (req, res) => {
  res.set("Cache-Control", "no-store");

  const token = readSessionToken(req);
  if (token) {
    await revokeSession(token);
  }
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions());
  res.status(200).json({ message: "Logged out successfully." });
});

export default router;

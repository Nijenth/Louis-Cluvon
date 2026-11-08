/**
 * FILE: src/http/requireStorefrontOrigin.ts
 * PURPOSE: Only the storefront may change data through the API.
 *
 * Browsers send an Origin header with every cross-site POST, PATCH
 * and DELETE. Requiring it to equal STOREFRONT_ORIGIN stops another
 * website from using a signed-in customer's cookies to act for them
 * (cross-site request forgery). Put this middleware on every route
 * that changes data, after any rate limiter.
 */

import type { NextFunction, Request, Response } from "express";

import { runtimeEnvironment } from "../runtimeEnvironment.js";

export function requireStorefrontOrigin(req: Request, res: Response, next: NextFunction): void {
  if (req.get("origin") !== runtimeEnvironment.storefrontOrigin) {
    res.status(403).json({ error: "Origin not allowed." });
    return;
  }
  next();
}

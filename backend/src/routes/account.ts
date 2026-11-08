/**
 * FILE: src/routes/account.ts
 * PURPOSE: HTTP layer for the signed-in customer's account.
 *
 *   GET    /api/account/addresses      saved addresses
 *   POST   /api/account/addresses      add one
 *   PATCH  /api/account/addresses/:id  change some fields
 *   DELETE /api/account/addresses/:id  remove one
 *   PATCH  /api/account/profile        change the display name
 *
 * Every response is private (no-store). The customer always comes from
 * the verified session; the rules live in src/account/customerAccount.ts.
 * Unexpected errors go to the central error handler (app.ts).
 */

import { Router, type Request, type Response } from "express";

import {
  createAddress,
  deleteAddress,
  listAddresses,
  parseAddressUpdate,
  parseDisplayName,
  parseNewAddress,
  updateAddress,
  updateDisplayName,
} from "../account/customerAccount.js";
import { resolveCustomerId } from "../auth/customerSession.js";
import { requireStorefrontOrigin } from "../http/requireStorefrontOrigin.js";

const router = Router();

// Account data must never be stored by browsers or proxies.
router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

function requireJson(req: Request, res: Response): boolean {
  if (!req.is("application/json")) {
    res.status(415).json({ error: "JSON request required." });
    return false;
  }
  return true;
}

async function requireCustomer(req: Request, res: Response): Promise<string | null> {
  const userId = await resolveCustomerId(req);
  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
  }
  return userId;
}

function readObject(req: Request, res: Response, error: string): Record<string, unknown> | null {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    res.status(400).json({ error });
    return null;
  }
  return body as Record<string, unknown>;
}

function readAddressId(req: Request, res: Response): string | null {
  const addressId = req.params.id;
  if (typeof addressId !== "string" || addressId.length === 0 || addressId.length > 128) {
    res.status(400).json({ error: "Invalid address ID." });
    return null;
  }
  return addressId;
}

router.get("/addresses", async (req, res) => {
  const userId = await requireCustomer(req, res);
  if (!userId) return;

  res.status(200).json({ addresses: await listAddresses(userId) });
});

router.post("/addresses", requireStorefrontOrigin, async (req, res) => {
  if (!requireJson(req, res)) return;
  const userId = await requireCustomer(req, res);
  if (!userId) return;
  const body = readObject(req, res, "Invalid address data.");
  if (!body) return;

  const parsed = parseNewAddress(body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const address = await createAddress(userId, parsed.value);
  res.status(201).json({ message: "Address saved successfully.", address });
});

router.patch("/addresses/:id", requireStorefrontOrigin, async (req, res) => {
  if (!requireJson(req, res)) return;
  const userId = await requireCustomer(req, res);
  if (!userId) return;
  const addressId = readAddressId(req, res);
  if (!addressId) return;
  const body = readObject(req, res, "Invalid address data.");
  if (!body) return;

  const parsed = parseAddressUpdate(body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const address = await updateAddress(userId, addressId, parsed.value);
  if (!address) {
    res.status(404).json({ error: "Address not found." });
    return;
  }
  res.status(200).json({ message: "Address updated successfully.", address });
});

router.delete("/addresses/:id", requireStorefrontOrigin, async (req, res) => {
  const userId = await requireCustomer(req, res);
  if (!userId) return;
  const addressId = readAddressId(req, res);
  if (!addressId) return;

  if (!(await deleteAddress(userId, addressId))) {
    res.status(404).json({ error: "Address not found." });
    return;
  }
  res.status(200).json({ message: "Address deleted successfully." });
});

router.patch("/profile", requireStorefrontOrigin, async (req, res) => {
  if (!requireJson(req, res)) return;
  const userId = await requireCustomer(req, res);
  if (!userId) return;
  const body = readObject(req, res, "Invalid profile data.");
  if (!body) return;

  const parsed = parseDisplayName(body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const user = await updateDisplayName(userId, parsed.value);
  res.status(200).json({ message: "Profile updated successfully.", user });
});

export default router;

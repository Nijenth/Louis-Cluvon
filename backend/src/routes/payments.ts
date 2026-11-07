/*
 * ============================================================
 * LOUIS CLUVON — PAYMENT PROVIDER WEBHOOKS
 * File: backend/src/routes/payments.ts
 * ============================================================
 *
 * POST /api/payments/stripe/webhook
 *
 * Called by Stripe, not by the browser, so there is no session or
 * Origin check. Instead every request must carry a valid Stripe
 * signature over the exact raw body, which is why this router is
 * mounted before express.json() in src/app.ts.
 *
 * Responses: 200 when handled or ignored, 400 for a missing or bad
 * signature, 503 when payments are not configured, 500 on errors
 * (Stripe retries those).
 * ============================================================
 */

import express, { Router } from "express";

import { handleStripeEvent } from "../payments/handleStripeEvent.js";
import { getPaymentGateway } from "../payments/paymentGateway.js";

const router = Router();

router.post(
  "/stripe/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  async (req, res) => {
    const gateway = getPaymentGateway();
    if (!gateway) {
      return res.status(503).json({ error: "Payments are not configured" });
    }

    const signature = req.get("stripe-signature");
    if (!signature || !Buffer.isBuffer(req.body)) {
      return res.status(400).json({ error: "Missing Stripe signature" });
    }

    let event;
    try {
      event = gateway.parseWebhookEvent(req.body, signature);
    } catch {
      return res.status(400).json({ error: "Invalid Stripe signature" });
    }

    try {
      const outcome = await handleStripeEvent(event);
      return res.status(200).json({ received: true, outcome });
    } catch (error) {
      console.error(`Stripe event ${event.id} failed:`, error);
      return res.status(500).json({ error: "Unable to process event" });
    }
  },
);

export default router;

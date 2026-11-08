/**
 * FILE: src/routes/newsletter.ts
 * PURPOSE: Newsletter sign-up and opt-out.
 *
 * POST /api/newsletter/subscribe    { email }
 * POST /api/newsletter/unsubscribe  { email }
 *
 * Both answer the same way whether or not the address was already
 * on the list, so the endpoints can't be used to find out who is
 * subscribed. Nothing is emailed yet; this records consent only.
 *
 * Opt-out by address means anyone can unsubscribe an address they
 * know. That is the usual trade-off for a public form and the harm
 * is small; once emails are sent, each one should also carry a
 * signed one-click unsubscribe link.
 */

import { Router, type Request, type Response } from "express";

import { prisma } from "../db/prisma.js";
import { Prisma } from "../generated/prisma/client.js";
import { newsletterLimiter } from "../http/rateLimits.js";
import { runtimeEnvironment } from "../runtimeEnvironment.js";

const router = Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Returns the normalised address, or null if it isn't one.
export function normaliseNewsletterEmail(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const email = value.trim().toLowerCase();
  if (email.length === 0 || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return null;
  }
  return email;
}

// Shared checks: storefront origin and a valid address.
function readEmail(req: Request, res: Response): string | null {
  if (req.get("origin") !== runtimeEnvironment.storefrontOrigin) {
    res.status(403).json({ error: "Origin not allowed" });
    return null;
  }

  const body: unknown = req.body;
  const email = normaliseNewsletterEmail(
    typeof body === "object" && body !== null && "email" in body ? body.email : undefined,
  );
  if (!email) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return null;
  }
  return email;
}

router.post("/subscribe", newsletterLimiter, async (req, res) => {
  const email = readEmail(req, res);
  if (!email) {
    return;
  }

  const now = new Date();
  try {
    await prisma.newsletterSubscriber.upsert({
      where: { email },
      create: { email, source: "storefront", subscribedAt: now },
      // Re-subscribing after opting out starts a new consent.
      update: { subscribedAt: now, unsubscribedAt: null },
    });
  } catch (error) {
    // Two sign-ups for the same address at once: the other one won.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
      console.error("Newsletter sign-up failed:", error);
      res.status(500).json({ error: "We couldn't sign you up. Please try again." });
      return;
    }
  }

  res.status(200).json({ status: "subscribed" });
});

router.post("/unsubscribe", newsletterLimiter, async (req, res) => {
  const email = readEmail(req, res);
  if (!email) {
    return;
  }

  try {
    await prisma.newsletterSubscriber.updateMany({
      where: { email, unsubscribedAt: null },
      data: { unsubscribedAt: new Date() },
    });
  } catch (error) {
    console.error("Newsletter opt-out failed:", error);
    res.status(500).json({ error: "We couldn't update your preferences. Please try again." });
    return;
  }

  res.status(200).json({ status: "unsubscribed" });
});

export default router;

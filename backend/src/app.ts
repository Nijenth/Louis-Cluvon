/*
 * ============================================================
 * LOUIS CLUVON — EXPRESS APPLICATION
 * File: backend/src/app.ts
 * ============================================================
 *
 * PURPOSE:
 * Build the Express application: middleware and API routes.
 *
 * This module does not listen on a port or start background
 * jobs. src/server.ts does that, and integration tests call
 * createApp() directly with supertest.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";

import productsRouter from "./routes/products.js";
import cartRouter from "./routes/cart.js";
import authRouter from "./routes/auth.js";
import accountRouter from "./routes/account.js";
import ordersRouter from "./routes/orders.js";
import paymentsRouter from "./routes/payments.js";
import newsletterRouter from "./routes/newsletter.js";

// ============================================================
// SECTION 2: CREATE THE APPLICATION
// ============================================================

export function createApp() {
  const app = express();

  // SECTION 2.0: SECURITY HEADERS
  // nosniff, frame protection, a strict CSP for API responses, HSTS,
  // and no X-Powered-By. The storefront's own headers are set by
  // whatever serves the built frontend.
  app.use(helmet());

  // SECTION 2.1: PAYMENT WEBHOOKS
  // Mounted before express.json(): Stripe signatures are checked
  // against the exact raw request body.
  app.use("/api/payments", paymentsRouter);

  // SECTION 2.2: REQUEST PARSING
  // Read JSON request bodies and guest-cart cookies.
  app.use(express.json({ limit: "16kb" }));
  app.use(cookieParser());

  // SECTION 2.3: HEALTH CHECK
  // GET /api/health → 200 when the server is responding.
  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      service: "louis-cluvon-api",
    });
  });

  // SECTION 2.4: API ROUTES
  app.use("/api/products", productsRouter);
  app.use("/api/cart", cartRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/account", accountRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/newsletter", newsletterRouter);

  return app;
}

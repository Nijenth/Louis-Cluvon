/*
 * ============================================================
 * LOUIS CLUVON — BACKEND SERVER
 * File: backend/src/server.ts
 * ============================================================
 *
 * PURPOSE:
 * This file creates and starts our Express HTTP server.
 *
 * RESPONSIBILITIES:
 * 1. Initialize Express.
 * 2. Configure the server port.
 * 3. Define our first API endpoint.
 * 4. Start listening for incoming HTTP requests.
 *
 * DEBUGGING:
 * Search "SECTION:" in Cursor to jump between code sections.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

// Import Express, the framework we use to build our API.
import express from "express";

// PRODUCT API IMPORT
import productsRouter from "./routes/products.js";

import cookieParser from "cookie-parser";
import cartRouter from "./routes/cart.js";
// SECTION: CUSTOMER AUTHENTICATION API
import authRouter from "./routes/auth.js";
// ============================================================
// SECTION: CUSTOMER ACCOUNT API IMPORT
// ============================================================

import accountRouter from "./routes/account.js";

// ============================================================
// SECTION: CUSTOMER ORDERS API IMPORT
// ============================================================

import ordersRouter from "./routes/orders.js";

// ============================================================
// SECTION: AUTOMATIC RESERVATION EXPIRATION CLEANUP
// ============================================================

import { startReservationCleanupScheduler }
  from "./checkout/startReservationCleanupScheduler.js";

// ============================================================
// SECTION 2: SERVER CONFIGURATION
// ============================================================

// Create an Express application instance.
// We'll register routes and middleware on this object.
const app = express();

// SECTION: REQUEST PARSING
// Read JSON request bodies and guest-cart cookies.
app.use(express.json({ limit: "16kb" }));
app.use(cookieParser());

// Read PORT from the environment, or use 3001 by default.
// Number() converts an environment variable from text to a number.
const PORT = Number(process.env.PORT ?? 3001);

// ============================================================
// SECTION 3: API ROUTES
// ============================================================

// HEALTH CHECK ENDPOINT
// Method: GET
// URL: http://localhost:3001/api/health
//
// PURPOSE:
// Check whether the Express server is running and responding.
//
// PARAMETERS:
// _req = Incoming request (unused in this endpoint).
// res  = Outgoing response sent to the client.
//
// RETURNS:
// HTTP 200 with a JSON object.
app.get("/api/health", (_req, res) => {
  // Send a successful HTTP response as JSON.
  res.status(200).json({
    status: "ok",
    service: "louis-cluvon-api",
  });
});

// SECTION: REGISTER PRODUCT ENDPOINTS
// All product routes begin with /api/products.
app.use("/api/products", productsRouter);

// SECTION: REGISTER SHOPPING CART ENDPOINTS
app.use("/api/cart", cartRouter);

// ============================================================
// SECTION: REGISTER CUSTOMER AUTHENTICATION ENDPOINTS
//
// All customer authentication requests begin with /api/auth.
// ============================================================

app.use("/api/auth", authRouter);

// ============================================================
// SECTION: REGISTER CUSTOMER ACCOUNT ENDPOINTS
//
// Handles authenticated profile and saved address operations.
// ============================================================

app.use("/api/account", accountRouter);

// ============================================================
// SECTION: REGISTER CUSTOMER ORDERS API
//
// All customer order requests begin with /api/orders.
// ============================================================

app.use("/api/orders", ordersRouter);

// ============================================================
// SECTION 4: START SERVER
// ============================================================

// ============================================================
// SECTION 4: START SERVER AND RESERVATION SCHEDULER
//
// PURPOSE:
// Start Express first, then enable periodic reservation
// cleanup in the development environment.
// ============================================================

app.listen(PORT, () => {

  // SECTION 4.1: CONFIRM EXPRESS STARTUP
  console.log(`Louis Cluvon API running on port ${PORT}`);

  // SECTION 4.2: START AUTOMATIC EXPIRATION CLEANUP
  startReservationCleanupScheduler();

});
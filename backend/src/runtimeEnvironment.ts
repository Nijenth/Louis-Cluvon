import { validateEnvironment } from "./environment.js";
import { configurePaymentGateway } from "./payments/paymentGateway.js";
import { validateStripeEnvironment } from "./payments/stripeConfig.js";

// Environment files are loaded by entry points, not here.
// See src/server.ts and docs/adr/0001.
export const runtimeEnvironment = validateEnvironment(process.env);

// Stripe is optional; invalid or live keys stop the server here.
export const stripeConfig = validateStripeEnvironment(process.env);
configurePaymentGateway(stripeConfig);

import { describe, expect, it } from "vitest";

import { validateStripeEnvironment } from "../src/payments/stripeConfig.js";

describe("validateStripeEnvironment", () => {
  it("disables payments when nothing is configured", () => {
    expect(validateStripeEnvironment({})).toBeNull();
  });

  it.each(["sk_test_abc123", "rk_test_abc123"])("accepts test key %s", (STRIPE_SECRET_KEY) => {
    expect(
      validateStripeEnvironment({ STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: "whsec_abc123" }),
    ).toEqual({ secretKey: STRIPE_SECRET_KEY, webhookSecret: "whsec_abc123" });
  });

  it.each(["sk_live_abc123", "rk_live_abc123", "pk_live_abc123"])(
    "refuses live key %s",
    (STRIPE_SECRET_KEY) => {
      expect(() =>
        validateStripeEnvironment({ STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: "whsec_abc123" }),
      ).toThrow(/live key/);
    },
  );

  it.each(["pk_test_abc123", "abc", "sk_test_", " sk_test_abc123"])(
    "rejects a malformed key %s",
    (STRIPE_SECRET_KEY) => {
      expect(() =>
        validateStripeEnvironment({ STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: "whsec_abc123" }),
      ).toThrow(/test key/);
    },
  );

  it("requires the webhook secret with the API key", () => {
    expect(() => validateStripeEnvironment({ STRIPE_SECRET_KEY: "sk_test_abc123" })).toThrow(
      /STRIPE_WEBHOOK_SECRET/,
    );
  });

  it("requires the API key with the webhook secret", () => {
    expect(() => validateStripeEnvironment({ STRIPE_WEBHOOK_SECRET: "whsec_abc123" })).toThrow(
      /STRIPE_SECRET_KEY/,
    );
  });
});

/**
 * FILE: src/payments/stripeConfig.ts
 * PURPOSE: Validate Stripe settings at startup.
 *
 * Payments are optional: with no Stripe variables set, checkout still
 * reserves orders and the payment endpoints answer 503.
 *
 * Only TEST keys are accepted. Live keys are refused until live
 * payments are separately authorized (see AGENTS.md).
 */

export type StripeConfig = {
  secretKey: string;
  webhookSecret: string;
};

// sk_test_ = full secret key, rk_test_ = restricted key.
const TEST_KEY_PATTERN = /^(sk|rk)_test_[A-Za-z0-9]+$/;
const LIVE_KEY_PATTERN = /^(sk|rk|pk)_live_/;
const WEBHOOK_SECRET_PATTERN = /^whsec_[A-Za-z0-9]+$/;

export function validateStripeEnvironment(env: NodeJS.ProcessEnv): StripeConfig | null {
  const secretKey = env.STRIPE_SECRET_KEY ?? "";
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET ?? "";

  if (!secretKey && !webhookSecret) {
    return null;
  }

  if (LIVE_KEY_PATTERN.test(secretKey)) {
    throw new Error(
      "STRIPE_SECRET_KEY is a live key. Only Stripe test keys are allowed.",
    );
  }

  if (!TEST_KEY_PATTERN.test(secretKey)) {
    throw new Error(
      "STRIPE_SECRET_KEY must be a Stripe test key (sk_test_… or rk_test_…).",
    );
  }

  if (!WEBHOOK_SECRET_PATTERN.test(webhookSecret)) {
    throw new Error(
      "STRIPE_WEBHOOK_SECRET must be set to a webhook signing secret (whsec_…).",
    );
  }

  return { secretKey, webhookSecret };
}

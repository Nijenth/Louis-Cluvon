export function validateEnvironment(env: NodeJS.ProcessEnv) {
  const mode = env.NODE_ENV;
  if (mode !== "development" && mode !== "test" && mode !== "production") {
    throw new Error("NODE_ENV must be development, test, or production.");
  }

  const portValue = env.PORT ?? "3001";
  const port = Number(portValue);
  if (!/^\d+$/.test(portValue) || port < 1 || port > 65535) {
    throw new Error("PORT must be a decimal integer from 1 to 65535.");
  }

  const storefrontOrigin =
    env.STOREFRONT_ORIGIN ??
    (mode === "production" ? undefined : "http://localhost:5173");

  if (storefrontOrigin === undefined) {
    throw new Error("STOREFRONT_ORIGIN is required in production.");
  }

  const origin = URL.canParse(storefrontOrigin)
    ? new URL(storefrontOrigin)
    : undefined;

  // Compare against the serialized origin that browsers send.
  if (
    !origin ||
    (origin.protocol !== "http:" && origin.protocol !== "https:") ||
    origin.origin !== storefrontOrigin
  ) {
    throw new Error("STOREFRONT_ORIGIN must be an exact HTTP or HTTPS origin.");
  }

  // Behind a proxy or load balancer the client IP is in
  // X-Forwarded-For. TRUST_PROXY = how many proxies sit in front of
  // the API (usually 1 on a hosting platform); unset or 0 = none.
  // Without it, every visitor shares the proxy's IP and one
  // person's failed logins rate-limit everyone.
  const trustProxyValue = env.TRUST_PROXY ?? "0";
  const trustProxy = Number(trustProxyValue);
  if (!/^\d+$/.test(trustProxyValue) || trustProxy > 10) {
    throw new Error("TRUST_PROXY must be a whole number of proxies from 0 to 10.");
  }

  return {
    port,
    storefrontOrigin,
    trustProxy,
    secureCookies: mode === "production",
    developmentFeaturesEnabled: mode === "development",
  };
}

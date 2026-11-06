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

  return {
    port,
    storefrontOrigin,
    secureCookies: mode === "production",
    developmentFeaturesEnabled: mode === "development",
  };
}

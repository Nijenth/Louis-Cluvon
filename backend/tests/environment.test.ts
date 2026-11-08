import { describe, expect, it } from "vitest";

import { validateEnvironment } from "../src/environment.js";

describe("validateEnvironment", () => {
  it("keeps the local defaults in explicit development mode", () => {
    expect(validateEnvironment({ NODE_ENV: "development" })).toEqual({
      port: 3001,
      storefrontOrigin: "http://localhost:5173",
      trustProxy: 0,
      secureCookies: false,
      developmentFeaturesEnabled: true,
    });
  });

  it("disables development features in test mode", () => {
    expect(validateEnvironment({ NODE_ENV: "test" }).developmentFeaturesEnabled)
      .toBe(false);
  });

  it("uses the configured production port and origin with secure cookies", () => {
    expect(validateEnvironment({
      NODE_ENV: "production",
      PORT: "8443",
      STOREFRONT_ORIGIN: "https://shop.example",
    })).toEqual({
      port: 8443,
      storefrontOrigin: "https://shop.example",
      trustProxy: 0,
      secureCookies: true,
      developmentFeaturesEnabled: false,
    });
  });

  it.each([undefined, "", "prodution", "Development", " development "])(
    "rejects an unset or unsupported mode (%s)",
    (NODE_ENV) => {
      expect(() => validateEnvironment({ NODE_ENV })).toThrow(/^NODE_ENV /);
    },
  );

  it.each(["1", "65535"])("accepts port boundary %s", (PORT) => {
    expect(validateEnvironment({ NODE_ENV: "development", PORT }).port)
      .toBe(Number(PORT));
  });

  it.each(["", "0", "-1", "65536", "1.5", "3e3", "0xbb9", " 3001 ", "http"])(
    "rejects invalid port %s",
    (PORT) => {
      expect(() => validateEnvironment({ NODE_ENV: "development", PORT }))
        .toThrow(/^PORT /);
    },
  );

  it("requires an explicit origin in production", () => {
    expect(() => validateEnvironment({ NODE_ENV: "production" }))
      .toThrow("STOREFRONT_ORIGIN is required in production.");
  });

  it("accepts a custom development origin", () => {
    expect(validateEnvironment({
      NODE_ENV: "development",
      STOREFRONT_ORIGIN: "http://127.0.0.1:4173",
    }).storefrontOrigin).toBe("http://127.0.0.1:4173");
  });

  it.each([
    "", "*", "null", "shop.example", "ftp://shop.example",
    "https://shop.example/", "https://shop.example/path",
    "https://shop.example?query", "https://shop.example#fragment",
    "https://example-user@example.test", "https://shop.example:443",
    " https://shop.example",
  ])("rejects a value browsers will not send as that origin (%s)", (origin) => {
    expect(() => validateEnvironment({
      NODE_ENV: "development",
      STOREFRONT_ORIGIN: origin,
    })).toThrow("STOREFRONT_ORIGIN must be an exact HTTP or HTTPS origin.");
  });

  it.each([["0", 0], ["1", 1], ["10", 10]])("accepts TRUST_PROXY %s", (TRUST_PROXY, hops) => {
    expect(validateEnvironment({ NODE_ENV: "production", STOREFRONT_ORIGIN: "https://shop.example", TRUST_PROXY }).trustProxy)
      .toBe(hops);
  });

  it.each(["", "true", "-1", "1.5", "11", " 1 "])("rejects invalid TRUST_PROXY %s", (TRUST_PROXY) => {
    expect(() => validateEnvironment({ NODE_ENV: "development", TRUST_PROXY }))
      .toThrow(/^TRUST_PROXY /);
  });
});

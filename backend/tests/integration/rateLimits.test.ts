/**
 * Security headers and rate limits at the HTTP boundary.
 *
 * Kept in its own file: rate-limit counters are per module instance,
 * and Vitest isolates each test file, so exhausting them here does
 * not affect other suites.
 */

import request from "supertest";
import { beforeAll, describe, expect, test } from "vitest";

import { createApp } from "../../src/app.js";
import { resetDatabase, TEST_ORIGIN } from "./helpers.js";

const app = createApp();

beforeAll(resetDatabase);

describe("security headers", () => {
  test("API responses carry protective headers", async () => {
    const response = await request(app).get("/api/health");

    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(response.headers["strict-transport-security"]).toBeDefined();
    expect(response.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("rate limits", () => {
  test("checkout is limited to 30 attempts per 15 minutes", async () => {
    const attempt = () =>
      request(app).post("/api/orders/checkout").set("Origin", TEST_ORIGIN).send({});

    for (let i = 0; i < 30; i++) {
      expect((await attempt()).status).not.toBe(429);
    }
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.body.error).toMatch(/Too many checkout attempts/);
  });

  test("starting payment is limited to 60 attempts per 15 minutes", async () => {
    const attempt = () =>
      request(app).post("/api/orders/LC-0000000000000000/payment").set("Origin", TEST_ORIGIN);

    for (let i = 0; i < 60; i++) {
      expect((await attempt()).status).not.toBe(429);
    }
    expect((await attempt()).status).toBe(429);
  });

  test("Stripe webhooks are not rate limited", async () => {
    for (let i = 0; i < 70; i++) {
      const response = await request(app)
        .post("/api/payments/stripe/webhook")
        .set("Content-Type", "application/json")
        .send("{}");
      expect(response.status).not.toBe(429);
    }
  });
});

describe("newsletter rate limit", () => {
  test("newsletter requests are limited to 10 per 15 minutes", async () => {
    const attempt = () =>
      request(app).post("/api/newsletter/subscribe").set("Origin", TEST_ORIGIN).send({ email: "x" });

    for (let i = 0; i < 10; i++) {
      expect((await attempt()).status).toBe(400);
    }
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.body.error).toMatch(/Too many requests/);
  });
});

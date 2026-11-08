/**
 * Shared HTTP behaviour: the storefront-origin check on every route
 * that changes data, and one JSON shape for errors.
 */

import request from "supertest";
import { describe, expect, test } from "vitest";

import { createApp } from "../../src/app.js";

const app = createApp();

describe("storefront origin", () => {
  test.each([
    ["post", "/api/auth/register"],
    ["post", "/api/auth/login"],
    ["post", "/api/auth/logout"],
    ["post", "/api/cart/items"],
    ["patch", "/api/cart/items/x"],
    ["delete", "/api/cart/items/x"],
    ["post", "/api/cart/merge"],
    ["post", "/api/account/addresses"],
    ["patch", "/api/account/addresses/x"],
    ["delete", "/api/account/addresses/x"],
    ["patch", "/api/account/profile"],
    ["post", "/api/orders/checkout"],
    ["post", "/api/orders/LC-0000000000000000/payment"],
    ["post", "/api/newsletter/subscribe"],
    ["post", "/api/newsletter/unsubscribe"],
  ] as const)("%s %s refuses another origin", async (method, path) => {
    const response = await request(app)[method](path).set("Origin", "https://evil.example").send({});
    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: "Origin not allowed." });
  });
});

describe("errors", () => {
  test("an unknown API address answers JSON 404", async () => {
    const response = await request(app).get("/api/no-such-thing");
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Not found." });
  });

  test("malformed JSON answers 400 without details", async () => {
    const response = await request(app)
      .post("/api/newsletter/subscribe")
      .set("Content-Type", "application/json")
      .send('{"email": ');
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Request body must be valid JSON." });
  });

  test("an oversized body answers 413", async () => {
    const response = await request(app)
      .post("/api/newsletter/subscribe")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ email: "x".repeat(20_000) }));
    expect(response.status).toBe(413);
    expect(response.body).toEqual({ error: "Request body is too large." });
  });
});

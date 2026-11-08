/**
 * Sign-in must not reveal which email addresses have accounts:
 * an unknown email and a wrong password get the same answer.
 */

import request from "supertest";
import { beforeAll, describe, expect, test } from "vitest";

import { createApp } from "../../src/app.js";
import { resetDatabase, TEST_ORIGIN } from "./helpers.js";

const app = createApp();
const EMAIL = "known@example.test";
const PASSWORD = "correct-horse-battery-staple";

const login = (email: string, password: string) =>
  request(app).post("/api/auth/login").set("Origin", TEST_ORIGIN).send({ email, password });

beforeAll(async () => {
  await resetDatabase();
  const registered = await request(app)
    .post("/api/auth/register")
    .set("Origin", TEST_ORIGIN)
    .send({ email: EMAIL, password: PASSWORD, displayName: "Known Customer" });
  expect(registered.status).toBe(201);
});

describe("POST /api/auth/login", () => {
  test("an unknown email and a wrong password get the same 401", async () => {
    const unknown = await login("nobody@example.test", PASSWORD);
    const wrong = await login(EMAIL, "not-the-password-at-all");

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  test("the right password signs in", async () => {
    const response = await login(EMAIL, PASSWORD);
    expect(response.status).toBe(200);
    expect(response.headers["set-cookie"]?.[0]).toMatch(/^lc_auth=/);
  });
});

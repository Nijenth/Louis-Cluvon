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

  test("login needs JSON with an email and password", async () => {
    const form = await request(app).post("/api/auth/login").set("Origin", TEST_ORIGIN).type("form").send("email=x");
    expect(form.status).toBe(415);
    const missing = await request(app).post("/api/auth/login").set("Origin", TEST_ORIGIN).send({ email: EMAIL });
    expect(missing.status).toBe(400);
    expect(missing.body).toEqual({ error: "Email and password are required." });
  });
});

describe("session", () => {
  test("/me answers for a signed-in customer, and logout ends the session", async () => {
    const signedIn = await login(EMAIL, PASSWORD);
    const cookie = String(signedIn.headers["set-cookie"]?.[0]).split(";")[0]!;

    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ authenticated: true, user: { email: EMAIL, displayName: "Known Customer" } });
    expect(me.body.user).not.toHaveProperty("passwordHash");
    expect(me.headers["cache-control"]).toBe("no-store");

    const out = await request(app).post("/api/auth/logout").set("Origin", TEST_ORIGIN).set("Cookie", cookie);
    expect(out.status).toBe(200);
    expect(String(out.headers["set-cookie"]?.[0])).toMatch(/^lc_auth=;/);

    const after = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(after.status).toBe(401);
    expect(after.body).toEqual({ error: "Invalid or expired session." });
  });

  test("/me without a session cookie answers 401", async () => {
    const response = await request(app).get("/api/auth/me");
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Authentication required." });
  });
});

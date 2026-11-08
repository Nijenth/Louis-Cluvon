/**
 * Sign-up validation. The register limiter allows 5 requests per IP
 * per 15 minutes, so this file makes exactly 5.
 */

import request from "supertest";
import { beforeAll, expect, test } from "vitest";

import { createApp } from "../../src/app.js";
import { prisma, resetDatabase, TEST_ORIGIN } from "./helpers.js";

const app = createApp();
const register = (body: object) =>
  request(app).post("/api/auth/register").set("Origin", TEST_ORIGIN).send(body);

beforeAll(resetDatabase);

test("rejects bad input, creates an account, then refuses the same email", async () => {
  const badEmail = await register({ email: "not-an-email", password: "correct-horse-battery" });
  expect(badEmail.status).toBe(400);
  expect(badEmail.body).toEqual({ error: "A valid email address is required." });

  const shortPassword = await register({ email: "ava@example.test", password: "short" });
  expect(shortPassword.body).toEqual({ error: "Password must contain 12 to 128 characters." });

  const longName = await register({ email: "ava@example.test", password: "correct-horse-battery", displayName: "x".repeat(81) });
  expect(longName.body).toEqual({ error: "Display name is too long." });

  const created = await register({ email: "  Ava@Example.TEST ", password: "correct-horse-battery", displayName: " Ava " });
  expect(created.status).toBe(201);
  expect(created.body.user).toMatchObject({ email: "ava@example.test", displayName: "Ava" });
  expect(created.body.user).not.toHaveProperty("passwordHash");
  const stored = await prisma.user.findUniqueOrThrow({ where: { email: "ava@example.test" } });
  expect(stored.passwordHash).toMatch(/^\$argon2id\$/);

  const duplicate = await register({ email: "ava@example.test", password: "another-long-password" });
  expect(duplicate.status).toBe(409);
  expect(duplicate.body).toEqual({ error: "Unable to register with this email." });
});

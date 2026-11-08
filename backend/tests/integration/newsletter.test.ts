/**
 * Newsletter sign-up and opt-out through the HTTP boundary.
 *
 * The limiter allows 10 newsletter requests per IP per 15 minutes
 * and this file makes 8. The limit itself is tested in
 * rateLimits.test.ts.
 */

import request from "supertest";
import { beforeAll, describe, expect, test } from "vitest";

import { createApp } from "../../src/app.js";
import { prisma, resetDatabase, TEST_ORIGIN } from "./helpers.js";

const app = createApp();

const subscribe = (email: unknown, origin = TEST_ORIGIN) =>
  request(app).post("/api/newsletter/subscribe").set("Origin", origin).send({ email });
const unsubscribe = (email: unknown) =>
  request(app).post("/api/newsletter/unsubscribe").set("Origin", TEST_ORIGIN).send({ email });

beforeAll(resetDatabase);

describe("newsletter", () => {
  test("subscribing stores one lowercase row and repeats answer the same", async () => {
    const first = await subscribe("  Ada@Example.TEST ");
    const second = await subscribe("ada@example.test");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);

    const rows = await prisma.newsletterSubscriber.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: "ada@example.test", unsubscribedAt: null });
  });

  test("rejects invalid addresses", async () => {
    expect((await subscribe("not-an-email")).status).toBe(400);
    expect((await subscribe(["a@b.co"])).status).toBe(400);
  });

  test("rejects other origins", async () => {
    const response = await subscribe("eve@example.test", "https://evil.example");
    expect(response.status).toBe(403);
    expect(await prisma.newsletterSubscriber.count({ where: { email: "eve@example.test" } })).toBe(0);
  });

  test("unsubscribing marks the row and does not reveal unknown addresses", async () => {
    const known = await unsubscribe("ADA@example.test");
    const unknown = await unsubscribe("nobody@example.test");

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);

    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({
      where: { email: "ada@example.test" },
    });
    expect(row.unsubscribedAt).toBeInstanceOf(Date);
    expect(await prisma.newsletterSubscriber.count({ where: { email: "nobody@example.test" } })).toBe(0);
  });

  test("subscribing again clears the opt-out", async () => {
    expect((await subscribe("ada@example.test")).status).toBe(200);
    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({
      where: { email: "ada@example.test" },
    });
    expect(row.unsubscribedAt).toBeNull();
  });
});

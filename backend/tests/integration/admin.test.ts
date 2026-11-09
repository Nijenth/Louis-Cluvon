/**
 * Staff dashboard API: separate staff accounts and sign-in, what staff
 * see, and how orders move through fulfilment with an audit trail.
 */

import { createHash, randomBytes, randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import request from "supertest";
import { beforeEach, describe, expect, test } from "vitest";

import { createStaffAccount, resetStaffPassword, setStaffDisabled } from "../../src/admin/staffAuth.js";
import { createApp } from "../../src/app.js";
import { createPendingOrder } from "../../src/checkout/createPendingOrder.js";
import { createCustomer, prisma, resetDatabase, setStock, TEST_ORIGIN, type TestCustomer } from "./helpers.js";

const SKU = "LC01-M-SUI-007-CST-44";
const app = createApp();

type TestStaff = { id: string; email: string; cookie: string };

let staff: TestStaff;
let shopper: TestCustomer;

// A staff account with a signed-in session, made directly in the
// database so most tests don't spend the sign-in rate limit.
async function createStaff(): Promise<TestStaff> {
  const token = randomBytes(32).toString("hex");
  const member = await prisma.staffUser.create({
    data: {
      email: `staff-${randomBytes(6).toString("hex")}@example.invalid`,
      passwordHash: `disabled-test-account-${randomBytes(16).toString("hex")}`,
      displayName: "Integration Test Staff",
      sessions: {
        create: {
          tokenHash: createHash("sha256").update(token).digest("hex"),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      },
    },
  });
  return { id: member.id, email: member.email, cookie: `lc_staff=${token}` };
}

// A customer who could really sign in to the shop.
async function createCustomerWithPassword(email: string, password: string): Promise<void> {
  await prisma.user.create({
    data: { email, passwordHash: await argon2.hash(password, { type: argon2.argon2id }) },
  });
}

beforeEach(async () => {
  await resetDatabase();
  await setStock(SKU, 50);
  staff = await createStaff();
  shopper = await createCustomer([{ sku: SKU, quantity: 1 }]);
});

const signIn = (email: string, password: string, origin = TEST_ORIGIN) =>
  request(app).post("/api/admin/auth/login").set("Origin", origin).send({ email, password });

// The lc_staff cookie from a sign-in response, ready to send back.
function staffCookieFrom(response: request.Response): string {
  const header = response.headers["set-cookie"] as unknown as string[] | undefined;
  const cookie = header?.find((value) => value.startsWith("lc_staff="));
  if (!cookie) throw new Error("No staff cookie was set.");
  return cookie.split(";")[0] ?? "";
}

// Puts one suit back in the customer's bag (checkout empties it).
async function fillBag(customer: TestCustomer): Promise<void> {
  const variant = await prisma.productVariant.findUniqueOrThrow({ where: { sku: SKU } });
  await prisma.cartItem.upsert({
    where: { cartId_variantId: { cartId: customer.cartId, variantId: variant.id } },
    create: { cartId: customer.cartId, variantId: variant.id, quantity: 1 },
    update: {},
  });
}

// A paid order, as the Stripe webhook would leave it.
async function paidOrder(customer = shopper): Promise<string> {
  await fillBag(customer);
  const { order } = await createPendingOrder(customer.id, {
    addressId: customer.addressId,
    idempotencyKey: randomUUID(),
  });
  await prisma.order.update({
    where: { orderNumber: order.orderNumber },
    data: { status: "CONFIRMED", paidAt: new Date(), reservationExpiresAt: null },
  });
  return order.orderNumber;
}

const advance = (orderNumber: string, status: string, cookie = staff.cookie) =>
  request(app)
    .patch(`/api/admin/orders/${orderNumber}/status`)
    .set("Origin", TEST_ORIGIN)
    .set("Cookie", cookie)
    .send({ status });

describe("staff accounts are separate from customers", () => {
  test("signed-out visitors and customers are refused", async () => {
    const orderNumber = await paidOrder();

    expect((await request(app).get("/api/admin/orders")).status).toBe(401);
    const customerList = await request(app).get("/api/admin/orders").set("Cookie", shopper.cookie);
    expect(customerList.status).toBe(401);
    expect(customerList.body).toEqual({ error: "Staff sign-in required." });
    expect((await request(app).get(`/api/admin/orders/${orderNumber}`).set("Cookie", shopper.cookie)).status).toBe(401);
    expect((await advance(orderNumber, "PROCESSING", shopper.cookie)).status).toBe(401);
    expect((await prisma.order.findUniqueOrThrow({ where: { orderNumber } })).status).toBe("CONFIRMED");
  });

  test("a staff session can't shop or use customer pages", async () => {
    expect((await request(app).get("/api/auth/me").set("Cookie", staff.cookie)).status).toBe(401);
    expect((await request(app).get("/api/orders").set("Cookie", staff.cookie)).status).toBe(401);
    const checkout = await request(app)
      .post("/api/orders/checkout")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", staff.cookie)
      .send({ addressId: shopper.addressId, idempotencyKey: randomUUID() });
    expect(checkout.status).toBe(401);
    expect(await prisma.order.count()).toBe(0);
  });

  test("a customer's password doesn't open the dashboard", async () => {
    await createCustomerWithPassword("shopper@example.test", "shopper-password-1234");
    const response = await signIn("shopper@example.test", "shopper-password-1234");
    expect(response.status).toBe(401);
    expect(response.headers["set-cookie"]).toBeUndefined();
  });
});

// Sign-in is limited to 10 attempts per 15 minutes per IP, and this
// file uses all 10. Make new staff sessions with createStaff() rather
// than signing in.
describe("staff sign-in", () => {
  test("signs in with the right password, sets a strict cookie for /api/admin only, and signs out", async () => {
    const created = await createStaffAccount({ email: "Packer@Example.test", displayName: "Packer" });
    expect(created?.password).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(await createStaffAccount({ email: "packer@example.test", displayName: null })).toBeNull();

    expect((await signIn("packer@example.test", "wrong-password-1234")).status).toBe(401);
    expect((await signIn("nobody@example.test", "wrong-password-1234")).body).toEqual({
      error: "Invalid email or password.",
    });
    expect((await signIn("packer@example.test", created!.password, "https://evil.example")).status).toBe(403);

    const response = await signIn("PACKER@example.test", created!.password);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ staff: { email: "packer@example.test", displayName: "Packer" } });
    const setCookie = (response.headers["set-cookie"] as unknown as string[]).join(";");
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Strict/);
    expect(setCookie).toMatch(/Path=\/api\/admin/);

    const cookie = staffCookieFrom(response);
    const me = await request(app).get("/api/admin/auth/me").set("Cookie", cookie);
    expect(me.body).toEqual({ staff: { email: "packer@example.test", displayName: "Packer" } });
    expect((await request(app).get("/api/admin/orders").set("Cookie", cookie)).status).toBe(200);

    const out = await request(app).post("/api/admin/auth/logout").set("Origin", TEST_ORIGIN).set("Cookie", cookie);
    expect(out.status).toBe(200);
    expect((await request(app).get("/api/admin/orders").set("Cookie", cookie)).status).toBe(401);
  });

  test("disabling an account or resetting its password ends its sessions at once", async () => {
    const created = await createStaffAccount({ email: "temp@example.test", displayName: null });
    const cookie = staffCookieFrom(await signIn("temp@example.test", created!.password));

    expect(await setStaffDisabled("temp@example.test", true)).toBe("updated");
    expect((await request(app).get("/api/admin/orders").set("Cookie", cookie)).status).toBe(401);
    expect((await signIn("temp@example.test", created!.password)).status).toBe(401);

    expect(await setStaffDisabled("temp@example.test", false)).toBe("updated");
    const again = staffCookieFrom(await signIn("temp@example.test", created!.password));
    const reset = await resetStaffPassword("temp@example.test");
    expect((await request(app).get("/api/admin/orders").set("Cookie", again)).status).toBe(401);
    expect((await signIn("temp@example.test", created!.password)).status).toBe(401);
    expect((await signIn("temp@example.test", reset!.password)).status).toBe(200);

    expect(await setStaffDisabled("nobody@example.test", true)).toBe("not_found");
    expect(await resetStaffPassword("nobody@example.test")).toBeNull();
  });
});

describe("requests", () => {
  test("changes need the storefront origin, and responses are never cached", async () => {
    const orderNumber = await paidOrder();
    const response = await request(app)
      .patch(`/api/admin/orders/${orderNumber}/status`)
      .set("Origin", "https://evil.example")
      .set("Cookie", staff.cookie)
      .send({ status: "PROCESSING" });
    expect(response.status).toBe(403);

    const list = await request(app).get("/api/admin/orders").set("Cookie", staff.cookie);
    expect(list.headers["cache-control"]).toBe("no-store");
  });

});

describe("viewing orders", () => {
  test("lists every customer's orders newest first, with filters and pages", async () => {
    const other = await createCustomer([{ sku: SKU, quantity: 2 }]);
    const first = await paidOrder();
    const second = await paidOrder(other);
    await prisma.order.update({ where: { orderNumber: first }, data: { createdAt: new Date(Date.now() - 60_000) } });

    const all = await request(app).get("/api/admin/orders").set("Cookie", staff.cookie);
    expect(all.status).toBe(200);
    expect(all.body).toMatchObject({ page: 1, pageSize: 25, total: 2 });
    expect(all.body.orders.map((o: { orderNumber: string }) => o.orderNumber)).toEqual([second, first]);
    expect(all.body.orders[0]).toMatchObject({ status: "CONFIRMED", itemCount: 1, shippingRecipientName: "Test Customer" });
    expect(all.body.orders[0].customerEmail).toMatch(/^customer-.+@example\.invalid$/);
    expect(all.body.orders[0]).not.toHaveProperty("id");

    await advance(first, "PROCESSING");
    const processing = await request(app).get("/api/admin/orders?status=PROCESSING").set("Cookie", staff.cookie);
    expect(processing.body.orders.map((o: { orderNumber: string }) => o.orderNumber)).toEqual([first]);

    const pageTwo = await request(app).get("/api/admin/orders?page=2").set("Cookie", staff.cookie);
    expect(pageTwo.body).toMatchObject({ page: 2, total: 2, orders: [] });

    expect((await request(app).get("/api/admin/orders?status=LOST").set("Cookie", staff.cookie)).status).toBe(400);
    expect((await request(app).get("/api/admin/orders?page=0").set("Cookie", staff.cookie)).status).toBe(400);
  });

  test("shows one order with its customer, items and history", async () => {
    const orderNumber = await paidOrder();
    const response = await request(app).get(`/api/admin/orders/${orderNumber}`).set("Cookie", staff.cookie);
    expect(response.status).toBe(200);
    expect(response.body.order).toMatchObject({
      orderNumber,
      status: "CONFIRMED",
      customer: { displayName: "Integration Test Customer" },
      shippingCity: "Test City",
      history: [],
    });
    expect(response.body.order.items).toEqual([expect.objectContaining({ sku: SKU, quantity: 1 })]);
    expect(response.body.order).not.toHaveProperty("userId");

    expect((await request(app).get("/api/admin/orders/LC-0000000000000000").set("Cookie", staff.cookie)).status).toBe(404);
    expect((await request(app).get("/api/admin/orders/not-an-order").set("Cookie", staff.cookie)).status).toBe(404);
  });
});

describe("fulfilment", () => {
  test("moves a paid order through each step, recording who did it", async () => {
    const orderNumber = await paidOrder();

    for (const status of ["PROCESSING", "SHIPPED", "DELIVERED"]) {
      const response = await advance(orderNumber, status);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ orderNumber, status });
    }

    const detail = await request(app).get(`/api/admin/orders/${orderNumber}`).set("Cookie", staff.cookie);
    expect(detail.body.order.history).toEqual([
      expect.objectContaining({ fromStatus: "CONFIRMED", toStatus: "PROCESSING", changedBy: staff.email }),
      expect.objectContaining({ fromStatus: "PROCESSING", toStatus: "SHIPPED", changedBy: staff.email }),
      expect.objectContaining({ fromStatus: "SHIPPED", toStatus: "DELIVERED", changedBy: staff.email }),
    ]);

    // The customer sees it too.
    const own = await request(app).get(`/api/orders/${orderNumber}`).set("Cookie", shopper.cookie);
    expect(own.body.order.status).toBe("DELIVERED");
  });

  test("steps can't be skipped, and unpaid or cancelled orders can't be fulfilled", async () => {
    const paid = await paidOrder();
    const skip = await advance(paid, "SHIPPED");
    expect(skip.status).toBe(409);
    expect(skip.body.error).toMatch(/CONFIRMED now/);

    await fillBag(shopper);
    const { order: unpaid } = await createPendingOrder(shopper.id, {
      addressId: shopper.addressId,
      idempotencyKey: randomUUID(),
    });
    expect((await advance(unpaid.orderNumber, "PROCESSING")).status).toBe(409);

    await prisma.order.update({ where: { orderNumber: unpaid.orderNumber }, data: { status: "CANCELLED" } });
    expect((await advance(unpaid.orderNumber, "PROCESSING")).status).toBe(409);
    expect(await prisma.orderStatusChange.count()).toBe(0);
  });

  test("only PROCESSING, SHIPPED and DELIVERED can be set", async () => {
    const orderNumber = await paidOrder();
    for (const status of ["CONFIRMED", "CANCELLED", "PENDING_PAYMENT", "shipped", 3]) {
      const response = await advance(orderNumber, status as string);
      expect(response.status).toBe(400);
    }
    expect((await advance("LC-0000000000000000", "PROCESSING")).status).toBe(404);
  });

  test("two staff clicking the same step at once change the order once", async () => {
    const orderNumber = await paidOrder();
    const colleague = await createStaff();

    const results = await Promise.all([
      advance(orderNumber, "PROCESSING"),
      advance(orderNumber, "PROCESSING", colleague.cookie),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.orderStatusChange.count()).toBe(1);
    expect((await prisma.order.findUniqueOrThrow({ where: { orderNumber } })).status).toBe("PROCESSING");
  });
});

/**
 * The shopping bag API through HTTP, for guests and signed-in
 * customers: adding, limits, stock, quantity changes, removal,
 * ownership, guest-bag expiry and merging into an account.
 */

import request from "supertest";
import { beforeEach, describe, expect, test } from "vitest";

import { createApp } from "../../src/app.js";
import { createCustomer, prisma, resetDatabase, setStock, TEST_ORIGIN } from "./helpers.js";

const SUIT = "LC01-M-SUI-007-CST-44";
const BAG = "LC01-L-BAG-013-ROS-M-PAL";
const app = createApp();

beforeEach(async () => {
  await resetDatabase();
  await setStock(SUIT, 20);
  await setStock(BAG, 20);
});

// The guest cookie as "name=value", taken from a response.
function guestCookie(response: request.Response): string {
  const raw = ([] as string[]).concat(response.headers["set-cookie"] ?? []).find((c) => c.startsWith("lc_guest_cart="));
  if (!raw) throw new Error("No guest cookie set");
  return raw.split(";")[0]!;
}

const add = (sku: string, quantity: number, cookie?: string) => {
  const req = request(app).post("/api/cart/items").set("Origin", TEST_ORIGIN);
  if (cookie) req.set("Cookie", cookie);
  return req.send({ sku, quantity });
};
const getCart = (cookie?: string) => {
  const req = request(app).get("/api/cart");
  if (cookie) req.set("Cookie", cookie);
  return req;
};
const patch = (itemId: string, quantity: number, cookie?: string) => {
  const req = request(app).patch(`/api/cart/items/${itemId}`).set("Origin", TEST_ORIGIN);
  if (cookie) req.set("Cookie", cookie);
  return req.send({ quantity });
};
const remove = (itemId: string, cookie?: string) => {
  const req = request(app).delete(`/api/cart/items/${itemId}`).set("Origin", TEST_ORIGIN);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

describe("guest bag", () => {
  test("a visitor without a bag sees an empty one", async () => {
    const response = await getCart();
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [] });
    expect(await prisma.cart.count()).toBe(0);
  });

  test("the first add creates a bag and a private cookie; later adds increase the line", async () => {
    const first = await add(SUIT, 1);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ message: "Added to bag", sku: SUIT, quantity: 1 });
    const setCookie = ([] as string[]).concat(first.headers["set-cookie"] ?? []).join(";");
    expect(setCookie).toMatch(/lc_guest_cart=[a-f0-9]{64}/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Path=\/api\/cart/);

    const cookie = guestCookie(first);
    const second = await add(SUIT, 2, cookie);
    expect(second.status).toBe(200);
    expect(second.body.quantity).toBe(3);

    const bag = await getCart(cookie);
    const variant = await prisma.productVariant.findUniqueOrThrow({ where: { sku: SUIT } });
    expect(bag.body.items).toHaveLength(1);
    expect(bag.body.items[0]).toMatchObject({
      sku: SUIT,
      quantity: 3,
      unitPrice: { amount: variant.priceAmount, currency: variant.currency },
      lineTotal: { amount: variant.priceAmount * 3, currency: variant.currency },
      availability: "IN_STOCK",
    });
    expect(bag.body.items[0]).not.toHaveProperty("onHand");
  });

  test("a line can't go over 10 units or over the stock available", async () => {
    const cookie = guestCookie(await add(SUIT, 8));
    const over = await add(SUIT, 3, cookie);
    expect(over.status).toBe(409);
    expect(over.body.error).toBe("Requested quantity exceeds available stock or cart limit");

    await setStock(BAG, 1);
    const tooMany = await add(BAG, 2, cookie);
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error).toBe("Insufficient stock");
  });

  test("rejects unknown products and bad input", async () => {
    expect((await add("NO-SUCH-SKU", 1)).status).toBe(404);
    expect((await add(SUIT, 0)).status).toBe(400);
    expect((await add(SUIT, 11)).status).toBe(400);
    expect((await add(SUIT, 1.5)).status).toBe(400);
    const notJson = await request(app).post("/api/cart/items").set("Origin", TEST_ORIGIN).type("form").send("sku=x");
    expect(notJson.status).toBe(415);
  });

  test("quantity changes and removal only reach the shopper's own items", async () => {
    const mine = guestCookie(await add(SUIT, 1));
    const theirs = guestCookie(await add(BAG, 1));
    const myItemId = (await getCart(mine)).body.items[0].id as string;

    expect((await patch(myItemId, 4, theirs)).status).toBe(404);
    expect((await remove(myItemId, theirs)).status).toBe(404);

    const updated = await patch(myItemId, 4, mine);
    expect(updated.status).toBe(200);
    expect(updated.body).toEqual({ message: "Cart quantity updated", sku: SUIT, quantity: 4 });

    await setStock(SUIT, 3);
    const overStock = await patch(myItemId, 5, mine);
    expect(overStock.status).toBe(409);
    expect(overStock.body.error).toBe("Requested quantity exceeds available stock");

    expect((await remove(myItemId, mine)).body).toEqual({ message: "Item removed from bag" });
    expect((await remove(myItemId, mine)).status).toBe(404);
    expect((await getCart(mine)).body.items).toEqual([]);
  });

  test("changes without a guest cookie are refused", async () => {
    const response = await patch("anything", 2);
    expect(response.status).toBe(401);
    expect(response.body.error).toBe("Guest cart not found");
    expect((await remove("anything")).status).toBe(401);
  });

  test("an expired guest bag is treated as gone, and adding starts a new one", async () => {
    const cookie = guestCookie(await add(SUIT, 1));
    const itemId = (await getCart(cookie)).body.items[0].id as string;
    await prisma.cart.updateMany({ data: { expiresAt: new Date(Date.now() - 1_000) } });

    expect((await getCart(cookie)).body.items).toEqual([]);
    const change = await patch(itemId, 2, cookie);
    expect(change.status).toBe(401);
    expect(change.body.error).toBe("Shopping cart not found or expired");

    const again = await add(SUIT, 1, cookie);
    expect(again.status).toBe(201);
    expect(guestCookie(again)).not.toBe(cookie);
  });
});

describe("customer bag", () => {
  test("adds to the account bag, creating it when missing", async () => {
    const alice = await createCustomer();
    await prisma.cart.delete({ where: { id: alice.cartId } });

    const first = await add(SUIT, 1, alice.cookie);
    expect(first.status).toBe(201);
    expect(first.headers["set-cookie"]).toBeUndefined();

    const second = await add(SUIT, 1, alice.cookie);
    expect(second.status).toBe(200);
    expect(second.body.quantity).toBe(2);
    expect((await getCart(alice.cookie)).body.items[0]).toMatchObject({ sku: SUIT, quantity: 2 });
  });

  test("one customer can't change another customer's items", async () => {
    const alice = await createCustomer([{ sku: SUIT, quantity: 1 }]);
    const bob = await createCustomer();
    const aliceItemId = (await getCart(alice.cookie)).body.items[0].id as string;

    expect((await patch(aliceItemId, 3, bob.cookie)).status).toBe(404);
    expect((await remove(aliceItemId, bob.cookie)).status).toBe(404);
    expect((await patch(aliceItemId, 3, alice.cookie)).status).toBe(200);
  });

  test("a customer without a bag gets 404 for changes", async () => {
    const alice = await createCustomer();
    await prisma.cart.delete({ where: { id: alice.cartId } });
    const response = await patch("anything", 2, alice.cookie);
    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Shopping cart not found or expired");
  });
});

describe("merging the guest bag on sign-in", () => {
  test("moves the guest lines into the account and clears the guest cookie", async () => {
    const guest = guestCookie(await add(BAG, 2));
    const alice = await createCustomer([{ sku: SUIT, quantity: 1 }]);

    const response = await request(app)
      .post("/api/cart/merge")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", `${alice.cookie}; ${guest}`);

    expect(response.status).toBe(200);
    expect(response.body.merged).toBe(true);
    expect(([] as string[]).concat(response.headers["set-cookie"] ?? []).join(";")).toMatch(/lc_guest_cart=;/);
    const skus = ((await getCart(alice.cookie)).body.items as Array<{ sku: string }>).map((i) => i.sku).sort();
    expect(skus).toEqual([BAG, SUIT].sort());
  });

  test("needs a signed-in customer, and does nothing without a guest bag", async () => {
    const anonymous = await request(app).post("/api/cart/merge").set("Origin", TEST_ORIGIN);
    expect(anonymous.status).toBe(401);

    const alice = await createCustomer();
    const nothing = await request(app).post("/api/cart/merge").set("Origin", TEST_ORIGIN).set("Cookie", alice.cookie);
    expect(nothing.body).toEqual({ merged: false, mergedVariants: 0 });
  });
});

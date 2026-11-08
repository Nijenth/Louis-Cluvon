/**
 * Address book and profile rules through HTTP: validation, trimming,
 * partial updates and the exact error messages the storefront shows.
 * Ownership between customers is covered in ownership.test.ts.
 */

import request from "supertest";
import { beforeEach, describe, expect, test } from "vitest";

import { createApp } from "../../src/app.js";
import { createCustomer, resetDatabase, TEST_ORIGIN, type TestCustomer } from "./helpers.js";

const app = createApp();
let alice: TestCustomer;

beforeEach(async () => {
  await resetDatabase();
  alice = await createCustomer();
});

const send = (method: "post" | "patch" | "delete", path: string, body?: unknown, cookie = alice.cookie) => {
  const req = request(app)[method](path).set("Origin", TEST_ORIGIN).set("Cookie", cookie);
  return body === undefined ? req : req.send(body as object);
};

const VALID = {
  recipientName: "  Ava Laurent ",
  line1: "12 Residency Road",
  city: "Bengaluru",
  postalCode: "560025",
  countryCode: "in",
  label: "",
  phone: " +91 98765 43210 ",
};

describe("addresses", () => {
  test("a new address is trimmed and normalised, and listed newest first", async () => {
    const created = await send("post", "/api/account/addresses", VALID);
    expect(created.status).toBe(201);
    expect(created.body.message).toBe("Address saved successfully.");
    expect(created.body.address).toMatchObject({
      recipientName: "Ava Laurent",
      countryCode: "IN",
      label: null,
      phone: "+91 98765 43210",
      line2: null,
      region: null,
    });
    expect(created.body.address).not.toHaveProperty("userId");
    expect(created.headers["cache-control"]).toBe("no-store");

    const list = await request(app).get("/api/account/addresses").set("Cookie", alice.cookie);
    expect((list.body.addresses as Array<{ id: string }>)[0]!.id).toBe(created.body.address.id);
  });

  test.each([
    [{ ...VALID, recipientName: "   " }, "Missing or invalid required address fields."],
    [{ ...VALID, postalCode: "x".repeat(33) }, "Missing or invalid required address fields."],
    [{ ...VALID, countryCode: "IND" }, "A valid two-letter country code is required."],
    [{ ...VALID, region: 42 }, "Invalid optional address fields."],
    [["not", "an", "object"], "Invalid address data."],
  ])("rejects an invalid new address (%#)", async (body, error) => {
    const response = await send("post", "/api/account/addresses", body);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
  });

  test("a new address needs JSON and a signed-in customer", async () => {
    const form = await request(app)
      .post("/api/account/addresses")
      .set("Origin", TEST_ORIGIN)
      .set("Cookie", alice.cookie)
      .type("form")
      .send("city=x");
    expect(form.status).toBe(415);
    const anonymous = await request(app).post("/api/account/addresses").set("Origin", TEST_ORIGIN).send(VALID);
    expect(anonymous.status).toBe(401);
    expect(anonymous.body).toEqual({ error: "Authentication required." });
  });

  test("an update changes only the fields sent", async () => {
    const response = await send("patch", `/api/account/addresses/${alice.addressId}`, {
      city: " Mumbai ",
      line2: "",
      countryCode: "gb",
    });
    expect(response.status).toBe(200);
    expect(response.body.message).toBe("Address updated successfully.");
    expect(response.body.address).toMatchObject({
      city: "Mumbai",
      line2: null,
      countryCode: "GB",
      recipientName: "Test Customer",
      line1: "1 Test Street",
    });
  });

  test.each([
    [{}, "No valid address updates supplied."],
    [{ userId: "someone-else" }, "No valid address updates supplied."],
    [{ line1: "" }, "Invalid field: line1."],
    [{ phone: "9".repeat(41) }, "Invalid field: phone."],
    [{ countryCode: "1N" }, "Invalid country code."],
  ])("rejects an invalid update (%#)", async (body, error) => {
    const response = await send("patch", `/api/account/addresses/${alice.addressId}`, body);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
  });

  test("updating or deleting an unknown address answers 404", async () => {
    expect((await send("patch", "/api/account/addresses/nope", { city: "X" })).status).toBe(404);
    expect((await send("delete", "/api/account/addresses/nope")).status).toBe(404);
    const deleted = await send("delete", `/api/account/addresses/${alice.addressId}`);
    expect(deleted.body).toEqual({ message: "Address deleted successfully." });
  });
});

describe("profile", () => {
  test("changes the display name only", async () => {
    const response = await send("patch", "/api/account/profile", { displayName: "  Ava  " });
    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({ id: alice.id, displayName: "Ava" });
    expect(response.body.user).not.toHaveProperty("passwordHash");
  });

  test.each([
    [{ displayName: "Ava", email: "x@y.z" }, "Only displayName can be updated."],
    [{ displayName: 7 }, "A valid display name is required."],
    [{ displayName: "   " }, "Display name must contain 1 to 80 characters."],
    [{ displayName: "x".repeat(81) }, "Display name must contain 1 to 80 characters."],
  ])("rejects an invalid profile change (%#)", async (body, error) => {
    const response = await send("patch", "/api/account/profile", body);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
  });
});

import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

// Checkout: bag → delivery address → place order → confirmation → history.
// Registers 1 customer (see the registration budget note in account.spec.ts).

const PASSWORD = "correct-horse-battery-staple";

test("a customer can check out and see the order in their history", async ({ page, baseURL }) => {
  const id = randomUUID().slice(0, 8);
  const customer = { name: `Checkout Customer ${id}`, email: `checkout-${id}@example.test` };

  await page.goto("/register");
  await page.locator("#lc-register-name").fill(customer.name);
  await page.locator("#lc-register-email").fill(customer.email);
  await page.locator("#lc-register-password").fill(PASSWORD);
  await page.locator("#lc-register-confirm").fill(PASSWORD);
  await page.getByRole("button", { name: "Create Account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Account Created" })).toBeVisible();

  await page.goto("/login");
  await page.locator("#lc-login-email").fill(customer.email);
  await page.locator("#lc-login-password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: customer.name })).toBeVisible();

  // The address book UI is covered in account.spec.ts; create one directly.
  const address = await page.request.post("/api/account/addresses", {
    headers: { Origin: baseURL! },
    data: {
      recipientName: customer.name,
      line1: "12 Residency Road",
      city: "Bengaluru",
      postalCode: "560025",
      countryCode: "IN",
    },
  });
  expect(address.status()).toBe(201);

  await page.goto("/products/keystone-bag");
  await page.getByRole("button", { name: "Add to Bag" }).click();
  const bagLink = nav.getByRole("link", { name: /^Bag/ });
  await expect(bagLink).toContainText("(1)");

  await bagLink.click();
  await page.getByRole("link", { name: "Proceed to Checkout" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();

  const deliveryAddress = page.getByRole("radio", { name: new RegExp(customer.name) });
  await expect(deliveryAddress).toBeChecked();
  await expect(page.getByText("Keystone Bag")).toBeVisible();

  await page.getByRole("button", { name: "Place Order and Pay" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Order Reserved" })).toBeVisible();
  const orderHeading = page.getByRole("heading", { level: 2, name: /^Order LC-[0-9A-F]{16}$/ });
  await expect(orderHeading).toBeVisible();
  const orderNumber = (await orderHeading.textContent())!.replace("Order ", "");
  await expect(page.getByText("Awaiting payment")).toBeVisible();
  await expect(page.getByText(/reserved until/)).toBeVisible();
  await expect(page.getByText("12 Residency Road")).toBeVisible();
  await expect(bagLink).not.toContainText("(1)");

  // Stripe isn't configured for these tests, so payment can't start;
  // the customer stays on the reserved order with a clear message.
  await page.getByRole("button", { name: "Pay Now" }).click();
  await expect(page.getByRole("alert")).toContainText("Online payment is not available yet");

  await page.getByRole("link", { name: "← Your Orders" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your Orders" })).toBeVisible();
  await expect(page.getByRole("link", { name: orderNumber })).toBeVisible();
});

test("guests are asked to sign in at checkout", async ({ page }) => {
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { name: "Sign In to Check Out" })).toBeVisible();
});

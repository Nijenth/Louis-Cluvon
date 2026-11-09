import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

// Registration, sign-in, guest bag merge and the address book.
//
// The API allows 5 registrations per 15 minutes per IP address, and
// each run starts a fresh API server. These tests register 3 customers,
// so keep new account tests within that budget (or reuse a customer)
// rather than loosening the limiter for tests.

const PASSWORD = "correct-horse-battery-staple";

function newCustomer() {
  const id = randomUUID().slice(0, 8);
  return { name: `E2E Customer ${id}`, email: `e2e-${id}@example.test` };
}

async function register(page: Page, customer: { name: string; email: string }) {
  await page.goto("/register");
  await page.locator("#lc-register-name").fill(customer.name);
  await page.locator("#lc-register-email").fill(customer.email);
  await page.locator("#lc-register-password").fill(PASSWORD);
  await page.locator("#lc-register-confirm").fill(PASSWORD);
  await page.getByRole("button", { name: "Create Account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Account Created" })).toBeVisible();
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.locator("#lc-login-email").fill(email);
  await page.locator("#lc-login-password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
}

function accountLink(page: Page, name: string) {
  return page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name });
}

test("a new customer can register and sign in", async ({ page }) => {
  const customer = newCustomer();
  await register(page, customer);

  await page.getByRole("link", { name: "Continue to Sign In" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, customer.email);

  await expect(page.getByRole("heading", { level: 1, name: "Welcome Back" })).toBeVisible();
  await expect(accountLink(page, customer.name)).toBeVisible();

  // Once signed in, the sign-in and sign-up pages lead to the account.
  await page.goto("/register");
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/account$/);
});

test("a guest bag is kept after signing in", async ({ page }) => {
  const customer = newCustomer();
  await register(page, customer);

  await page.goto("/products/keystone-bag");
  await page.getByRole("button", { name: "Add to Bag" }).click();
  const bagLink = page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: /^Bag/ });
  await expect(bagLink).toContainText("(1)");

  await signIn(page, customer.email);
  await expect(accountLink(page, customer.name)).toBeVisible();

  await page.goto("/bag");
  await expect(page.getByRole("heading", { level: 2, name: "Keystone Bag" })).toBeVisible();
  await expect(bagLink).toContainText("(1)");
});

test("a signed-in customer can save a delivery address", async ({ page }) => {
  const customer = newCustomer();
  await register(page, customer);
  await signIn(page, customer.email);
  await expect(accountLink(page, customer.name)).toBeVisible();

  await page.goto("/account");
  await page.getByRole("link", { name: "Manage Addresses" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your Address Book" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No Saved Addresses" })).toBeVisible();

  await page.getByRole("button", { name: "Add New Address" }).click();
  await page.locator("#address-recipient").fill(customer.name);
  await page.locator("#address-line1").fill("12 Residency Road");
  await page.locator("#address-city").fill("Bengaluru");
  await page.locator("#address-postal").fill("560025");
  await page.locator("#address-country").fill("IN");
  await page.getByRole("button", { name: "Save Address" }).click();

  const savedAddresses = page.getByRole("region", { name: "Saved delivery addresses" });
  await expect(savedAddresses.getByText(customer.name)).toBeVisible();
  await expect(savedAddresses.getByText("12 Residency Road")).toBeVisible();

  // Saved on the server, so it is still there after a reload.
  await page.reload();
  await expect(savedAddresses.getByText("12 Residency Road")).toBeVisible();
});

test("the address book asks guests to sign in", async ({ page }) => {
  await page.goto("/account/addresses");
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
});

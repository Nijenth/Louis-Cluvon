import { expect, test } from "@playwright/test";

// A staff account (separate from customers) and a paid order are
// seeded into the throwaway test database
// (backend/tests/e2e/startDatabase.ts, E2E_STAFF).
const STAFF = { email: "staff@e2e.example.test", password: "e2e-staff-password-1234", name: "Store Staff" };
const PAID_ORDER = "LC-00000000000000E2";

test("staff sign in separately and move a paid order to delivered", async ({ page }) => {
  await page.goto("/admin/login");
  await expect(page.getByRole("heading", { level: 1, name: "Staff Sign In" })).toBeVisible();
  await page.locator("#lc-staff-email").fill(STAFF.email);
  await page.locator("#lc-staff-password").fill(STAFF.password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();

  // The dashboard has its own header, without the shop or the bag.
  await expect(page.getByRole("heading", { level: 1, name: "Orders" })).toBeVisible();
  const staffNav = page.getByRole("navigation", { name: "Staff" });
  await expect(staffNav.getByText(STAFF.name)).toBeVisible();
  await expect(page.getByRole("link", { name: /^Bag/ })).toHaveCount(0);

  await page.getByRole("link", { name: "To process" }).click();
  await page.getByRole("link", { name: PAID_ORDER }).click();
  await expect(page.getByRole("heading", { level: 1, name: PAID_ORDER })).toBeVisible();
  await expect(page.getByText("Paid Customer").first()).toBeVisible();

  for (const [button, label] of [
    ["Mark as processing", "Processing"],
    ["Mark as shipped", "Shipped"],
    ["Mark as delivered", "Delivered"],
  ] as const) {
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("region", { name: "Status" }).getByText(label, { exact: true })).toBeVisible();
  }

  await expect(page.getByText("Delivered. Nothing left to do.")).toBeVisible();
  await expect(page.getByRole("list").filter({ hasText: STAFF.email })).toBeVisible();

  await staffNav.getByRole("button", { name: "Sign Out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/admin/orders");
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("visitors are sent to staff sign-in, and staff accounts can't sign in to the shop", async ({ page }) => {
  await page.goto("/admin/orders");
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect((await page.request.get("/api/admin/orders")).status()).toBe(401);

  await page.goto("/login");
  await page.locator("#lc-login-email").fill(STAFF.email);
  await page.locator("#lc-login-password").fill(STAFF.password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Invalid email or password.");
});

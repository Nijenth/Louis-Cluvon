import { expect, test } from "@playwright/test";

// Guest browsing and shopping bag, in a real browser.

test("browse from the homepage to a product", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Shop Now" }).click();
  await expect(page).toHaveURL(/\/collections$/);
  await expect(page.getByRole("heading", { level: 1, name: "Our Collection" })).toBeVisible();

  await page.getByRole("link", { name: /Keystone Bag/ }).first().click();
  await expect(page).toHaveURL(/\/products\/keystone-bag$/);
  await expect(page.getByRole("heading", { level: 1, name: "Keystone Bag" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add to Bag" })).toBeEnabled();
});

test("a guest can add a product to the bag and change the quantity", async ({ page }) => {
  await page.goto("/products/keystone-bag");
  const reference = (await page.getByText(/^Ref\. /).textContent())?.replace("Ref. ", "").trim();
  expect(reference).toBeTruthy();

  await page.getByRole("button", { name: "Add to Bag" }).click();
  await expect(page.getByRole("status")).toBeVisible();

  const bagLink = page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: /^Bag/ });
  await expect(bagLink).toContainText("(1)");

  await bagLink.click();
  await expect(page.getByRole("heading", { level: 1, name: "Your Shopping Bag" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Keystone Bag" })).toBeVisible();
  await expect(page.getByText(`Ref. ${reference}`)).toBeVisible();

  await page.getByRole("button", { name: `Increase quantity for ${reference}` }).click();
  await expect(bagLink).toContainText("(2)");

  // The bag is stored on the server, so it survives a reload.
  await page.reload();
  await expect(page.getByRole("heading", { level: 2, name: "Keystone Bag" })).toBeVisible();
  await expect(bagLink).toContainText("(2)");
});

import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

// Homepage controls, information pages, catalogue filters and 404s.
// No registrations here (see the budget note in account.spec.ts).

test("homepage header and menu lead to real pages", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("link", { name: "Shopping bag" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your Shopping Bag" })).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign In" })).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: "Search the collection" }).click();
  await expect(page.getByRole("searchbox", { name: "Search the collection" })).toBeFocused();

  await page.goto("/");
  await page.getByRole("link", { name: "Contact Us" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Contact Us" })).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("navigation", { name: "Main menu" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await menu.getByRole("link", { name: "Men", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Men" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Meridian Suit" })).toBeVisible();
});

test("campaign tiles and service cards are links", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Women’s Fashion" }).click();
  await expect(page).toHaveURL(/department=WOMEN/);
  await expect(page.getByRole("heading", { level: 1, name: "Women" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Portico Blazer" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Meridian Suit" })).toHaveCount(0);

  await page.goto("/");
  await page.getByRole("link", { name: "Personalization" }).click();
  await expect(page).toHaveURL(/\/services#personalization$/);
  await expect(page.getByRole("heading", { level: 2, name: "Personalization" })).toBeInViewport();
});

test("the collection can be searched and shows starting prices", async ({ page }) => {
  await page.goto("/collections");
  await expect(page.getByText("From $4,100.00")).toBeVisible();

  await page.getByRole("searchbox", { name: "Search the collection" }).fill("keystone");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/search=keystone/);
  await expect(page.getByRole("link", { name: "Keystone Bag" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Portico Blazer" })).toHaveCount(0);

  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByRole("link", { name: "Portico Blazer" })).toBeVisible();

  await page.getByRole("searchbox", { name: "Search the collection" }).fill("zzzz-nothing");
  await page.keyboard.press("Enter");
  await expect(page.getByText("No pieces match “zzzz-nothing”.")).toBeVisible();
});

test("a visitor can subscribe to and unsubscribe from the newsletter", async ({ page }) => {
  const email = `news-${randomUUID().slice(0, 8)}@example.test`;

  await page.goto("/");
  const newsletter = page.getByRole("region", { name: "SIGN UP FOR LOUIS CLUVON UPDATES" });
  await newsletter.getByRole("textbox", { name: "Email address" }).fill("not-an-email");
  await newsletter.getByRole("button", { name: "Subscribe" }).click();
  await expect(newsletter.getByRole("alert")).toContainText("valid email");

  await newsletter.getByRole("textbox", { name: "Email address" }).fill(email);
  await newsletter.getByRole("button", { name: "Subscribe" }).click();
  await expect(newsletter.getByRole("status")).toContainText("You're on the list");

  await page.getByRole("link", { name: "Email Unsubscribe" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Email Unsubscribe" })).toBeVisible();
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("status")).toContainText("won't receive Louis Cluvon updates");
});

test("every footer link opens a page", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  const links = await footer.getByRole("link").evaluateAll((as) =>
    as.map((a) => ({ name: a.textContent!.trim(), href: a.getAttribute("href")! })),
  );
  expect(links.length).toBe(9);

  for (const link of links) {
    await page.goto(link.href);
    await expect(page.getByRole("heading", { level: 1 }), link.name).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/Not Found/);
  }
});

test("unknown addresses show a not-found page", async ({ page }) => {
  await page.goto("/this-page-does-not-exist");
  await expect(page.getByRole("heading", { level: 1, name: "Page Not Found" })).toBeVisible();
  await page.getByRole("link", { name: "Shop the Collection" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Our Collection" })).toBeVisible();

  await page.goto("/products/no-such-product");
  await expect(page.getByRole("heading", { level: 1, name: "Product Not Found" })).toBeVisible();
});

test("every page names itself in the browser tab", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Louis Cluvon | Luxury Fashion");
  await page.goto("/collections?department=MEN");
  await expect(page).toHaveTitle("Men Collection | Louis Cluvon");
  await page.goto("/products/keystone-bag");
  await expect(page).toHaveTitle("Keystone Bag | Louis Cluvon");
  await page.goto("/bag");
  await expect(page).toHaveTitle("Shopping Bag | Louis Cluvon");
  await page.goto("/faq");
  await expect(page).toHaveTitle("Frequently Asked Questions | Louis Cluvon");
  await page.goto("/no-such-page");
  await expect(page).toHaveTitle("Page Not Found | Louis Cluvon");
});

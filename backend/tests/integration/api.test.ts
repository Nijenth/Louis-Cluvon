/**
 * HTTP smoke tests for the catalog API (ported from the quarantined
 * api-smoke suite). Uses createApp() with supertest, so no server
 * needs to be listening and the development API is never contacted.
 */

import request from "supertest";
import { beforeAll, describe, expect, test } from "vitest";

import { createApp } from "../../src/app.js";
import { resetDatabase } from "./helpers.js";

type CatalogResponse = {
  data: Array<{
    slug: string;
    department: string;
    priceFrom: { amount: number; currency: string };
  }>;
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

const app = createApp();

beforeAll(resetDatabase);

describe("catalog API", () => {
  test("health endpoint returns 200", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "ok", service: "louis-cluvon-api" });
  });

  test("rejects an invalid sorting option", async () => {
    expect((await request(app).get("/api/products?sort=price_random")).status).toBe(400);
  });

  test("rejects an invalid page number", async () => {
    expect((await request(app).get("/api/products?page=0")).status).toBe(400);
  });

  test("search finds the Keystone Bag", async () => {
    const response = await request(app).get("/api/products?search=keystone");
    expect(response.status).toBe(200);
    const body = response.body as CatalogResponse;
    expect(body.data.some((product) => product.slug === "keystone-bag")).toBe(true);
  });

  test.each([
    ["price_asc", (a: number, b: number) => a - b],
    ["price_desc", (a: number, b: number) => b - a],
  ])("sorts by starting price (%s)", async (sort, compare) => {
    const response = await request(app).get(`/api/products?sort=${sort}&limit=24`);
    expect(response.status).toBe(200);
    const prices = (response.body as CatalogResponse).data.map((p) => p.priceFrom.amount);
    expect(prices.length).toBeGreaterThan(1);
    expect(prices).toEqual([...prices].sort(compare));
  });

  test("returns the correct products across pages", async () => {
    const full = (await request(app).get("/api/products?sort=price_asc&limit=24"))
      .body as CatalogResponse;
    const page1 = (await request(app).get("/api/products?sort=price_asc&page=1&limit=1"))
      .body as CatalogResponse;
    const page2 = (await request(app).get("/api/products?sort=price_asc&page=2&limit=1"))
      .body as CatalogResponse;

    expect(full.data.length).toBeGreaterThanOrEqual(2);
    expect(page1.data[0]?.slug).toBe(full.data[0]?.slug);
    expect(page2.data[0]?.slug).toBe(full.data[1]?.slug);
    expect(page1.pagination).toMatchObject({ page: 1, limit: 1, total: full.pagination.total });
    expect(page2.pagination.page).toBe(2);
  });

  test("filters products by department", async () => {
    const response = await request(app).get("/api/products?department=LEATHER_GOODS");
    expect(response.status).toBe(200);
    const body = response.body as CatalogResponse;
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data.every((product) => product.department === "LEATHER_GOODS")).toBe(true);
  });

  test("catalog entries carry their first image or null", async () => {
    const { prisma } = await import("./helpers.js");
    const keystone = await prisma.product.findUniqueOrThrow({ where: { slug: "keystone-bag" } });
    await prisma.productImage.createMany({
      data: [
        { productId: keystone.id, role: "BACK", src: "/back.svg", altText: "Back", position: 2 },
        { productId: keystone.id, role: "FRONT", src: "/front.svg", altText: "Front", position: 1 },
      ],
    });

    const body = (await request(app).get("/api/products?limit=24")).body as {
      data: Array<{ slug: string; image: { src: string; altText: string } | null }>;
    };
    expect(body.data.find((p) => p.slug === "keystone-bag")?.image).toEqual({
      src: "/front.svg",
      altText: "Front",
    });
    expect(body.data.filter((p) => p.slug !== "keystone-bag").every((p) => p.image === null)).toBe(true);
  });

  test("returns product details without inventory", async () => {
    const response = await request(app).get("/api/products/keystone-bag");
    expect(response.status).toBe(200);
    expect(response.body.name).toBe("Keystone Bag");
    expect(response.body.variants).toHaveLength(16);
    for (const variant of response.body.variants) {
      expect(variant).not.toHaveProperty("inventory");
    }
    expect(Array.isArray(response.body.images)).toBe(true);
  });

  test("returns 404 for a nonexistent product", async () => {
    const response = await request(app).get("/api/products/nonexistent-test-product-99999");
    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Product not found");
  });

  test("hides unpublished products", async () => {
    const { prisma } = await import("./helpers.js");
    await prisma.product.update({ where: { slug: "keystone-bag" }, data: { isPublished: false } });
    try {
      expect((await request(app).get("/api/products/keystone-bag")).status).toBe(404);
    } finally {
      await prisma.product.update({ where: { slug: "keystone-bag" }, data: { isPublished: true } });
    }
  });
});

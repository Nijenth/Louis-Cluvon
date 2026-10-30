/**
 * ============================================================
 * FILE: tests/api-smoke.test.ts
 *
 * PURPOSE:
 * Automatically verify basic Louis Cluvon API behavior.
 *
 * REQUIREMENT:
 * Our Express server must be running on port 3001.
 *
 * These tests only read data or send invalid requests.
 * They do not insert, update, or delete database records.
 * ============================================================
 */

// SECTION 1: IMPORT TESTING FUNCTIONS
// describe() groups related tests.
// test() defines a single test.
// expect() compares actual results with expected results.
import { describe, test, expect } from "vitest";

// SECTION 2: DEFINE OUR LOCAL API ADDRESS
// Node.js provides fetch() for HTTP requests.
const API_URL = "http://127.0.0.1:3001";

// SECTION 3: GROUP OUR API TESTS
describe("Louis Cluvon API - Basic Tests", () => {

  // ----------------------------------------------------------
  // TEST 1: HEALTH ENDPOINT
  // PURPOSE: Check that our Express server responds correctly.
  // ----------------------------------------------------------
  test("health endpoint returns HTTP 200", async () => {

    // Send a request to our existing health endpoint.
    const response = await fetch(`${API_URL}/api/health`);

    // HTTP 200 means the request was successful.
    expect(response.status).toBe(200);

    // Read the JSON response returned by Express.
    const body = await response.json();

    // Verify the expected health response.
    expect(body).toMatchObject({
      status: "ok",
      service: "louis-cluvon-api",
    });
  });

  // ----------------------------------------------------------
  // TEST 2: INVALID PRODUCT SORTING
  // PURPOSE: Verify that unsupported sorting is rejected.
  // ----------------------------------------------------------
  test("rejects an invalid sorting option", async () => {

    // price_random is not one of our supported sort options.
    const response = await fetch(
      `${API_URL}/api/products?sort=price_random`
    );

    // Our validation should return HTTP 400 (Bad Request).
    expect(response.status).toBe(400);
  });

  // ----------------------------------------------------------
  // TEST 3: INVALID PAGINATION
  // PURPOSE: Verify that page zero is rejected.
  // ----------------------------------------------------------
  test("rejects an invalid page number", async () => {

    // Our API requires page numbers to start at 1.
    const response = await fetch(
      `${API_URL}/api/products?page=0`
    );

    // Page 0 is invalid, so Express should return HTTP 400.
    expect(response.status).toBe(400);
  });

  // ----------------------------------------------------------
// TEST 4: PRODUCT SEARCH
//
// PURPOSE:
// Verify that customers can search for a published product.
//
// This test only reads data from our development database.
// ----------------------------------------------------------
test("search finds the Keystone Bag", async () => {

  // SECTION 1: Send a search request to Express.
  const response = await fetch(
    `${API_URL}/api/products?search=keystone`
  );

  // SECTION 2: Check that the request succeeded.
  expect(response.status).toBe(200);

  // SECTION 3: Convert the API response into a JS object.
  const body = await response.json();

  // SECTION 4: Verify that products are returned as an array.
  expect(Array.isArray(body.data)).toBe(true);

  // SECTION 5: Look for the Keystone Bag in the results.
  const found = body.data.some(
    (product: { slug: string }) =>
      product.slug === "keystone-bag"
  );

  // SECTION 6: The Keystone Bag must be present.
  expect(found).toBe(true);
});

// ----------------------------------------------------------
// TEST 5: PRICE SORTING (LOW TO HIGH)
//
// PURPOSE:
// Verify that PostgreSQL returns products in ascending
// order of their starting prices.
//
// This test reads data; it does not modify the database.
// ----------------------------------------------------------
test("sorts products by starting price ascending", async () => {

  // SECTION 1: Ask Express for products sorted by price.
  const response = await fetch(
    `${API_URL}/api/products?sort=price_asc&limit=24`
  );

  // SECTION 2: Confirm the API request succeeded.
  expect(response.status).toBe(200);

  // SECTION 3: Read and type the JSON response.
  const body = (await response.json()) as {
    data: Array<{
      priceFrom: {
        amount: number;
        currency: string;
      };
    }>;
  };

  // SECTION 4: Require at least two products.
  // Otherwise, we cannot meaningfully verify sorting.
  expect(body.data.length).toBeGreaterThan(1);

  // SECTION 5: Extract starting prices from the products.
  const prices = body.data.map(
    (product) => product.priceFrom.amount
  );

  // SECTION 6: Independently sort a COPY of these prices.
  // This gives us the expected lowest-to-highest order.
  const expectedPrices = [...prices].sort(
    (a, b) => a - b
  );

  // SECTION 7: Compare the API order with expected order.
  expect(prices).toEqual(expectedPrices);
});

// ----------------------------------------------------------
// TEST 6: PRICE SORTING (HIGH TO LOW)
//
// PURPOSE:
// Verify that the API returns products from the most
// expensive starting price to the least expensive.
//
// This test only reads data from PostgreSQL.
// ----------------------------------------------------------
test("sorts products by starting price descending", async () => {

  // SECTION 1: Request products ordered by highest price.
  const response = await fetch(
    `${API_URL}/api/products?sort=price_desc&limit=24`
  );

  // SECTION 2: Confirm the request succeeded.
  expect(response.status).toBe(200);

  // SECTION 3: Describe the JSON fields we need.
  const body = (await response.json()) as {
    data: Array<{
      priceFrom: {
        amount: number;
        currency: string;
      };
    }>;
  };

  // SECTION 4: Require at least two products.
  expect(body.data.length).toBeGreaterThan(1);

  // SECTION 5: Extract the starting prices.
  const prices = body.data.map(
    (product) => product.priceFrom.amount
  );

  // SECTION 6: Calculate the expected descending order.
  // b - a sorts numbers from highest to lowest.
  const expectedPrices = [...prices].sort(
    (a, b) => b - a
  );

  // SECTION 7: Compare the API results to the expected order.
  expect(prices).toEqual(expectedPrices);
});

// ----------------------------------------------------------
// TEST 7: PRODUCT CATALOG PAGINATION
//
// PURPOSE:
// Verify that pagination selects the correct products
// from the complete price-sorted catalog.
//
// This test does not modify database records.
// ----------------------------------------------------------
test("returns the correct products across pages", async () => {

  // SECTION 1: Retrieve the full sorted catalog.
  const fullResponse = await fetch(
    `${API_URL}/api/products?sort=price_asc&limit=24`
  );

  // SECTION 2: Retrieve the first product.
  const page1Response = await fetch(
    `${API_URL}/api/products?sort=price_asc&page=1&limit=1`
  );

  // SECTION 3: Retrieve the second product.
  const page2Response = await fetch(
    `${API_URL}/api/products?sort=price_asc&page=2&limit=1`
  );

  // SECTION 4: Verify successful HTTP responses.
  expect(fullResponse.status).toBe(200);
  expect(page1Response.status).toBe(200);
  expect(page2Response.status).toBe(200);

  // SECTION 5: Define the response format.
  type CatalogResponse = {
    data: Array<{ slug: string }>;
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };

  // SECTION 6: Read the three JSON responses.
  const full = (await fullResponse.json()) as CatalogResponse;
  const page1 = (await page1Response.json()) as CatalogResponse;
  const page2 = (await page2Response.json()) as CatalogResponse;

  // SECTION 7: Require at least two products for this test.
  expect(full.data.length).toBeGreaterThanOrEqual(2);

  // SECTION 8: Each requested page should contain one product.
  expect(page1.data).toHaveLength(1);
  expect(page2.data).toHaveLength(1);

  // SECTION 9: Verify correct product positions.
  expect(page1.data[0].slug).toBe(full.data[0].slug);
  expect(page2.data[0].slug).toBe(full.data[1].slug);

  // SECTION 10: Verify page metadata.
  expect(page1.pagination.page).toBe(1);
  expect(page2.pagination.page).toBe(2);
  expect(page1.pagination.limit).toBe(1);
  expect(page1.pagination.total).toBe(full.pagination.total);
});

// ----------------------------------------------------------
// TEST 8: DEPARTMENT FILTERING
//
// PURPOSE:
// Verify that requesting LEATHER_GOODS returns only
// products belonging to that department.
//
// This test reads data without modifying PostgreSQL.
// ----------------------------------------------------------
test("filters products by department", async () => {

  // SECTION 1: Request leather goods from Express.
  const response = await fetch(
    `${API_URL}/api/products?department=LEATHER_GOODS`
  );

  // SECTION 2: The request should succeed.
  expect(response.status).toBe(200);

  // SECTION 3: Define the response fields needed.
  const body = (await response.json()) as {
    data: Array<{
      name: string;
      department: string;
    }>;
  };

  // SECTION 4: Require at least one matching product.
  expect(body.data.length).toBeGreaterThan(0);

  // SECTION 5: Check every returned product.
  // every() returns true only if ALL products match.
  const allLeatherGoods = body.data.every(
    (product) => product.department === "LEATHER_GOODS"
  );

  // SECTION 6: Verify that no other department appears.
  expect(allLeatherGoods).toBe(true);
});

// ============================================================
// TEST 9: KEYSTONE BAG PRODUCT DETAILS
//
// PURPOSE:
// Verify that our API returns the Keystone Bag,
// including its 16 product variants.
// ============================================================

test("returns Keystone Bag details and variants", async () => {

  // SECTION 1: Request the product from our Express API.
  const response = await fetch(
    `${API_URL}/api/products/keystone-bag`
  );

  // SECTION 2: Confirm the request succeeded.
  expect(response.status).toBe(200);

  // SECTION 3: Read the product information.
  const product = await response.json();

  // SECTION 4: Verify the correct product was returned.
  expect(product.name).toBe("Keystone Bag");
  expect(product.slug).toBe("keystone-bag");

  // SECTION 5: Verify all 16 variants are present.
  expect(product.variants).toHaveLength(16);

  // SECTION 6: Verify internal inventory isn't exposed.
  for (const variant of product.variants) {
    expect(variant).not.toHaveProperty("inventory");
  }
});

// ============================================================
// TEST 10: PRODUCT IMAGE RESPONSE
//
// PURPOSE:
// Verify that our API returns an images array.
//
// The array may be empty because we haven't added
// actual product image records yet.
// ============================================================

test("returns a product images array", async () => {

  // SECTION 1: Request the Keystone Bag.
  const response = await fetch(
    `${API_URL}/api/products/keystone-bag`
  );

  // SECTION 2: Confirm the request succeeded.
  expect(response.status).toBe(200);

  // SECTION 3: Read the product response.
  const product = await response.json();

  // SECTION 4: Verify that images is an array.
  expect(Array.isArray(product.images)).toBe(true);

  // SECTION 5: Verify each image has public metadata.
  // This will also work when we add real images later.
  for (const image of product.images) {
    expect(image).toHaveProperty("src");
    expect(image).toHaveProperty("role");
    expect(image).toHaveProperty("altText");
  }
});

// ============================================================
// TEST 11: PRODUCT NOT FOUND
//
// PURPOSE:
// Verify that requesting a nonexistent product returns
// HTTP 404 instead of crashing our backend.
// ============================================================

test("returns HTTP 404 for a nonexistent product", async () => {

  // SECTION 1: Request a product that doesn't exist.
  const response = await fetch(
    `${API_URL}/api/products/nonexistent-test-product-99999`
  );

  // SECTION 2: Confirm Express returns HTTP 404.
  expect(response.status).toBe(404);

  // SECTION 3: Read the error response.
  const body = await response.json();

  // SECTION 4: Verify our public error message.
  expect(body.error).toBe("Product not found");
});

});
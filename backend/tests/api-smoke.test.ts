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

});
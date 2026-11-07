/**
 * FILE: tests/integration/setup.ts
 * PURPOSE: Point this test worker at the runner-owned database.
 *
 * Runs before each test file is imported. The application Prisma
 * client (src/db/prisma.ts) reads DATABASE_URL when it is first
 * imported, so it can only ever see the URI provided by globalSetup.
 */

import { inject } from "vitest";

import { TEST_ORIGIN } from "./constants.js";
import { verifyTestDatabase } from "./testDatabase.js";

const database = inject("testDatabase");

if (!database?.uri) {
  throw new Error("No integration database was provided by globalSetup.");
}

process.env.NODE_ENV = "test";
process.env.STOREFRONT_ORIGIN = TEST_ORIGIN;
process.env.DATABASE_URL = database.uri;
delete process.env.SHADOW_DATABASE_URL;

await verifyTestDatabase(database);

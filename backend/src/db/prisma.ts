/**
 * FILE: src/db/prisma.ts
 * PURPOSE: Give our backend one reusable Prisma database client.
 *
 * Other backend modules import this shared client rather than
 * creating a new database connection pool for every request.
 */

// SECTION 1: IMPORTS
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

// SECTION 2: READ DATABASE CONFIGURATION
// This module deliberately does NOT load backend/.env.
// Entry points (src/server.ts, seed and maintenance scripts) load it.
// Integration tests set DATABASE_URL to a disposable container that
// the test runner created, so importing this module from a test can
// never pick up the development database. See docs/adr/0001.
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is missing. Start the backend through an entry point " +
      "that loads backend/.env (for example `npm run dev`).",
  );
}

// SECTION 3: CONNECT PRISMA TO POSTGRESQL
// Prisma 7 uses a driver adapter for PostgreSQL.
const adapter = new PrismaPg({ connectionString });

// SECTION 4: EXPORT OUR SHARED DATABASE CLIENT
export const prisma = new PrismaClient({ adapter });

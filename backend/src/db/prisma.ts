/**
 * FILE: src/db/prisma.ts
 * PURPOSE: Give our backend one reusable Prisma database client.
 *
 * Other backend modules import this shared client rather than
 * creating a new database connection pool for every request.
 */

// SECTION 1: IMPORTS
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

// SECTION 2: READ PRIVATE DATABASE CONFIGURATION
// DATABASE_URL is stored in backend/.env, never in source code.
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is missing. Check backend/.env.");
}

// SECTION 3: CONNECT PRISMA TO POSTGRESQL
// Prisma 7 uses a driver adapter for PostgreSQL.
const adapter = new PrismaPg({ connectionString });

// SECTION 4: EXPORT OUR SHARED DATABASE CLIENT
export const prisma = new PrismaClient({ adapter });
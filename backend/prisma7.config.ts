/**
 * FILE: prisma7.config.ts
 * PURPOSE: Configures Prisma CLI and database migrations.
 */

import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  // SECTION 1: Locate our Prisma database schema.
  schema: "prisma/schema.prisma",

  // SECTION 2: Store database migration history.
  migrations: {
    path: "prisma/migrations",
  },

  // SECTION 3: Read credentials from our private .env file.
    // SECTION: DATABASE CONNECTIONS
  // DATABASE_URL is our real development database.
  // SHADOW_DATABASE_URL is only used for migration checks.

  datasource: {
    url: process.env["DATABASE_URL"],
    shadowDatabaseUrl: process.env["SHADOW_DATABASE_URL"],
  },
});
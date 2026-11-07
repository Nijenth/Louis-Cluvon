/**
 * FILE: tests/integration/testDatabase.ts
 * PURPOSE: Prepare and verify the disposable integration database.
 *
 * The test runner (globalSetup.ts) starts a PostgreSQL container for
 * this run only, then calls prepareTestDatabase() with the container's
 * admin URI. Workers call verifyTestDatabase() before any test writes.
 * See docs/adr/0001-disposable-test-databases.md.
 */

import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

export type TestDatabase = {
  uri: string;
  databaseName: string;
  marker: string;
};

declare module "vitest" {
  interface ProvidedContext {
    testDatabase: TestDatabase;
  }
}

// Sessions use a non-UTC zone so implicit time-zone conversions in
// reservation logic fail the tests instead of passing by accident.
export const TEST_TIME_ZONE = "Asia/Kolkata";

const MARKER_TABLE = "lc_test_run";
const migrationsDirectory = new URL("../../prisma/migrations/", import.meta.url);

// Errors thrown from Vitest's globalSetup lose their message when the
// stack trace is source-mapped, so print the reason and drop the frames.
export function setupError(message: string): Error {
  console.error(`\n[integration tests] ${message}\n`);
  const error = new Error(message);
  error.stack = `Error: ${message}`;
  return error;
}

// Refuse to run if the shell already points at a database. The only
// database URL the tests may use is the one this runner creates.
export function assertNoAmbientDatabase(env: NodeJS.ProcessEnv = process.env): void {
  for (const key of ["DATABASE_URL", "SHADOW_DATABASE_URL"]) {
    if (env[key]) {
      throw setupError(
        `Refusing to run integration tests: ${key} is set in this shell. ` +
          "Integration tests create their own database; unset it and retry.",
      );
    }
  }
}

function databaseUri(adminUri: string, databaseName: string): string {
  const url = new URL(adminUri);
  url.pathname = `/${databaseName}`;
  url.search = `?options=${encodeURIComponent(`-c TimeZone=${TEST_TIME_ZONE}`)}`;
  return url.toString();
}

// Apply the committed migrations in order. This mirrors
// `prisma migrate deploy` without needing Prisma engine downloads;
// CI also runs the real `prisma migrate deploy`.
async function applyMigrations(client: pg.Client): Promise<void> {
  const directories = readdirSync(migrationsDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  if (directories.length === 0) {
    throw new Error("No Prisma migrations found.");
  }

  for (const directory of directories) {
    const sql = readFileSync(
      new URL(`${directory}/migration.sql`, migrationsDirectory),
      "utf8",
    );
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw new Error(`Migration ${directory} failed: ${(error as Error).message}`);
    }
  }
}

export async function prepareTestDatabase(adminUri: string): Promise<TestDatabase> {
  const databaseName = `lc_test_${randomBytes(8).toString("hex")}`;
  const marker = randomBytes(16).toString("hex");

  const admin = new pg.Client({ connectionString: adminUri });
  await admin.connect();
  try {
    // The name is generated above from hex characters only.
    await admin.query(`CREATE DATABASE "${databaseName}"`);
  } finally {
    await admin.end();
  }

  const uri = databaseUri(adminUri, databaseName);
  const client = new pg.Client({ connectionString: uri });
  await client.connect();
  try {
    await client.query(`CREATE TABLE ${MARKER_TABLE} (marker text PRIMARY KEY)`);
    await client.query(`INSERT INTO ${MARKER_TABLE} (marker) VALUES ($1)`, [marker]);
    await applyMigrations(client);
  } finally {
    await client.end();
  }

  return { uri, databaseName, marker };
}

// Read the database name, marker and session time zone through the
// exact URI the application client will use.
export async function verifyTestDatabase(database: TestDatabase): Promise<void> {
  const client = new pg.Client({ connectionString: database.uri });
  await client.connect();
  try {
    const result = await client.query<{
      name: string;
      marker: string | null;
      timeZone: string;
    }>(
      `SELECT current_database() AS name,
              (SELECT marker FROM ${MARKER_TABLE} LIMIT 1) AS marker,
              current_setting('TimeZone') AS "timeZone"`,
    );
    const row = result.rows[0];

    if (
      !row ||
      row.name !== database.databaseName ||
      row.marker !== database.marker ||
      row.timeZone !== TEST_TIME_ZONE
    ) {
      throw new Error("Integration database identity check failed. Refusing to run tests.");
    }
  } finally {
    await client.end();
  }
}

export { MARKER_TABLE };

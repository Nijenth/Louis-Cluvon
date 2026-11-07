/**
 * FILE: tests/integration/globalSetup.ts
 * PURPOSE: Start a disposable PostgreSQL container for this test run.
 *
 * Requires Docker (Docker Desktop on Windows, or Docker on CI).
 * The container, its database and its credentials exist only for
 * this run and are removed afterwards.
 */

import type { TestProject } from "vitest/node";
import { PostgreSqlContainer } from "@testcontainers/postgresql";

import {
  assertNoAmbientDatabase,
  prepareTestDatabase,
  setupError,
} from "./testDatabase.js";

// Match the major version used in development and production.
const POSTGRES_IMAGE = "postgres:18-alpine";

export default async function setup(project: TestProject) {
  assertNoAmbientDatabase();

  let container;
  try {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  } catch (error) {
    throw setupError(
      "Could not start the PostgreSQL test container. Is Docker Desktop running? " +
        `(${(error as Error).message})`,
    );
  }

  try {
    const database = await prepareTestDatabase(container.getConnectionUri());
    project.provide("testDatabase", database);
  } catch (error) {
    await container.stop();
    throw setupError(`Could not prepare the test database: ${(error as Error).message}`);
  }

  return async () => {
    await container.stop();
  };
}

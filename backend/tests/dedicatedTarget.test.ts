import { describe, expect, it } from "vitest";

import {
  integrationPrismaSettings,
  prepareDedicatedTarget,
  verifyDedicatedSession,
} from "../scripts/integration/dedicatedTarget.js";

const target = { host: "127.0.0.1", port: 5432, database: "louis_cluvon_it_fixture" };
const identity = {
  systemIdentifier: "12345678901234567890",
  databaseOid: 42001,
  databaseOwner: "fixture_owner",
  marker: "a".repeat(32),
};
const credentials = {
  migration: { user: "lc_it_migrate_fixture", password: "synthetic-migration-password" },
  runtime: { user: "lc_it_runtime_fixture", password: "synthetic-runtime-password" },
};
const roleRestrictions = {
  login: true,
  superuser: false,
  createDb: false,
  createRole: false,
  replication: false,
  bypassRls: false,
  ownsDatabase: false,
  markerWritable: false,
  memberships: [],
  allowedDatabases: [target.database],
};
const approval = {
  scope: "dedicated-postgres-integration",
  target,
  identity,
  roles: {
    migration: { ...roleRestrictions, name: credentials.migration.user, schemaCreate: true },
    runtime: { ...roleRestrictions, name: credentials.runtime.user, schemaCreate: false },
  },
};
const config = { target, ...credentials };

describe("dedicated integration target preparation", () => {
  it("returns only approved, non-credential settings", () => {
    expect(prepareDedicatedTarget(config, approval)).toEqual({
      target,
      identity,
      roles: { migration: credentials.migration.user, runtime: credentials.runtime.user },
    });
    expect(integrationPrismaSettings).toEqual({
      schema: "prisma/schema.prisma",
      migrations: { path: "prisma/migrations" },
    });
  });

  it.each([undefined, null, {}, { ...approval, scope: "development" }])(
    "rejects missing or invalid separate approval (%j)",
    (record) => {
      expect(() => prepareDedicatedTarget(config, record)).toThrow(/separate target approval/i);
    },
  );

  it("does not use approval supplied in the connection input", () => {
    expect(() => prepareDedicatedTarget({ ...config, approval }, undefined))
      .toThrow(/separate target approval/i);
    expect(() => prepareDedicatedTarget({ ...config, approval }, approval))
      .toThrow(/integration configuration/i);
  });

  it.each([
    { host: "localhost" },
    { host: "192.0.2.1" },
    { port: 0 },
    { port: "5432" },
    { port: 65536 },
    { database: "louis_cluvon_dev" },
    { database: "louis_cluvon_it_" + "x".repeat(48) },
  ])("rejects an unsafe target even when it is listed in approval (%j)", (override) => {
    const unsafe = { ...target, ...override };
    expect(() => prepareDedicatedTarget({ ...config, target: unsafe }, { ...approval, target: unsafe }))
      .toThrow(/integration target/i);
  });

  it.each([{ port: 5433 }, { database: "louis_cluvon_it_other" }])(
    "rejects a valid-looking but unapproved endpoint (%j)",
    (override) => {
      expect(() => prepareDedicatedTarget({ ...config, target: { ...target, ...override } }, approval))
        .toThrow(/does not match separate approval/i);
    },
  );

  it.each([
    { systemIdentifier: "0" },
    { systemIdentifier: "18446744073709551616" },
    { databaseOid: 0 },
    { databaseOid: 4294967296 },
    { databaseOwner: "" },
    { marker: "unverified" },
  ])("rejects incomplete or invalid identity (%j)", (override) => {
    expect(() => prepareDedicatedTarget(config, { ...approval, identity: { ...identity, ...override } }))
      .toThrow(/target identity/i);
  });

  it.each([
    { login: false },
    { superuser: true },
    { createDb: true },
    { createRole: true },
    { replication: true },
    { bypassRls: true },
    { ownsDatabase: true },
    { markerWritable: true },
    { memberships: ["pg_write_all_data"] },
    { allowedDatabases: [target.database, "louis_cluvon_dev"] },
    { schemaCreate: true },
    { name: "postgres" },
  ])("rejects unsafe runtime role settings (%j)", (override) => {
    const roles = { ...approval.roles, runtime: { ...approval.roles.runtime, ...override } };
    expect(() => prepareDedicatedTarget(config, { ...approval, roles }))
      .toThrow(/runtime role restrictions/i);
  });

  it("requires migration DDL access without granting database ownership", () => {
    const roles = { ...approval.roles, migration: { ...approval.roles.migration, schemaCreate: false } };
    expect(() => prepareDedicatedTarget(config, { ...approval, roles }))
      .toThrow(/migration role restrictions/i);
    expect(() => prepareDedicatedTarget(config, {
      ...approval, identity: { ...identity, databaseOwner: credentials.migration.user },
    })).toThrow(/migration role restrictions/i);
  });

  it.each(["DATABASE_URL", "SHADOW_DATABASE_URL", "databaseUrl", "PGSERVICE"])(
    "rejects unexpected input %s instead of loading an application connection",
    (key) => {
      expect(() => prepareDedicatedTarget({ ...config, [key]: "synthetic-value" }, approval))
        .toThrow(/integration configuration/i);
    },
  );

  it.each([
    { user: "louis_cluvon_dev", password: "synthetic-developer-password" },
    { user: "postgres", password: "synthetic-administrator-password" },
    credentials.migration,
    { ...credentials.runtime, password: "" },
    { ...credentials.runtime, password: "synthetic\0invalid" },
  ])("rejects missing or mismatched role credentials", (runtime) => {
    expect(() => prepareDedicatedTarget({ ...config, runtime }, approval))
      .toThrow(/credentials must match/i);
  });

  it("rejects reuse of the same password across test roles", () => {
    const runtime = { ...credentials.runtime, password: credentials.migration.password };
    expect(() => prepareDedicatedTarget({ ...config, runtime }, approval)).toThrow(/must be distinct/i);
  });
});

describe("dedicated integration session evidence", () => {
  const prepared = prepareDedicatedTarget(config, approval);
  const runtimeEvidence = {
    target, identity, sessionUser: credentials.runtime.user, currentUser: credentials.runtime.user,
  };

  it("matches the expected target and actual login for each purpose", () => {
    expect(() => verifyDedicatedSession(prepared, "runtime", runtimeEvidence)).not.toThrow();
    expect(() => verifyDedicatedSession(prepared, "migration", {
      ...runtimeEvidence, sessionUser: credentials.migration.user, currentUser: credentials.migration.user,
    })).not.toThrow();
  });

  it.each([
    { target: { ...target, port: 5433 } },
    { identity: { ...identity, systemIdentifier: "5" } },
    { identity: { ...identity, databaseOid: 42002 } },
    { identity: { ...identity, databaseOwner: "different_owner" } },
    { identity: { ...identity, marker: "b".repeat(32) } },
    { sessionUser: "postgres" },
    { currentUser: credentials.migration.user },
  ])("rejects inconsistent server or role evidence (%j)", (override) => {
    expect(() => verifyDedicatedSession(prepared, "runtime", { ...runtimeEvidence, ...override }))
      .toThrow(/does not match/i);
  });

  it("rejects missing observations", () => {
    expect(() => verifyDedicatedSession(prepared, "runtime", undefined)).toThrow(/session evidence/i);
  });
});

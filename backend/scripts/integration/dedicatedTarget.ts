// Preparation only. No environment loading, datasource URL, or client creation.
export const integrationPrismaSettings = {
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
} as const;

function requireRecord(value: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Reflect.ownKeys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  ) {
    throw new Error("Invalid " + label + ".");
  }
  return value as Record<string, unknown>;
}

function readTarget(value: unknown) {
  const { host, port, database } = requireRecord(value, ["host", "port", "database"], "integration target");
  if (
    host !== "127.0.0.1" ||
    typeof port !== "number" ||
    !Number.isInteger(port) || port < 1 || port > 65535 ||
    typeof database !== "string" || !/^louis_cluvon_it_[a-z0-9_]{1,47}$/.test(database)
  ) {
    throw new Error("Integration target must use IPv4 loopback and a dedicated database.");
  }
  return { host, port, database } as const;
}

function readIdentity(value: unknown) {
  const { systemIdentifier, databaseOid, databaseOwner, marker } = requireRecord(
    value, ["systemIdentifier", "databaseOid", "databaseOwner", "marker"], "target identity",
  );
  if (
    typeof systemIdentifier !== "string" ||
    !/^[1-9][0-9]{0,19}$/.test(systemIdentifier) ||
    BigInt(systemIdentifier) > 0xffff_ffff_ffff_ffffn ||
    typeof databaseOid !== "number" ||
    !Number.isInteger(databaseOid) || databaseOid < 1 || databaseOid > 0xffff_ffff ||
    typeof databaseOwner !== "string" || !/^[a-z_][a-z0-9_]{0,62}$/.test(databaseOwner) ||
    typeof marker !== "string" || !/^[a-f0-9]{32}$/.test(marker)
  ) {
    throw new Error("Invalid target identity.");
  }
  return { systemIdentifier, databaseOid, databaseOwner, marker } as const;
}

const requiredRoleFlags = {
  login: true,
  superuser: false,
  createDb: false,
  createRole: false,
  replication: false,
  bypassRls: false,
  ownsDatabase: false,
  markerWritable: false,
} as const;

function readApprovedRole(
  value: unknown,
  purpose: "migration" | "runtime",
  database: string,
  databaseOwner: string,
) {
  const role = requireRecord(
    value, ["name", "memberships", "allowedDatabases", "schemaCreate", ...Object.keys(requiredRoleFlags)],
    purpose + " role restrictions",
  );
  const { name, memberships, allowedDatabases } = role;
  const pattern = purpose === "migration" ? /^lc_it_migrate_[a-z0-9_]{1,49}$/ : /^lc_it_runtime_[a-z0-9_]{1,49}$/;

  if (
    typeof name !== "string" || !pattern.test(name) || name === databaseOwner ||
    !Array.isArray(memberships) || memberships.length !== 0 ||
    !Array.isArray(allowedDatabases) || allowedDatabases.length !== 1 || allowedDatabases[0] !== database ||
    role.schemaCreate !== (purpose === "migration") ||
    Object.entries(requiredRoleFlags).some(([key, expected]) => role[key] !== expected)
  ) {
    throw new Error("Invalid " + purpose + " role restrictions.");
  }
  return name;
}

function readPassword(value: unknown, approvedUser: string): string {
  const { user, password } = requireRecord(value, ["user", "password"], "integration credentials");
  if (user !== approvedUser || typeof password !== "string" || !password.trim() || password.includes("\0")) {
    throw new Error("Integration credentials must match the approved login.");
  }
  return password;
}

export function prepareDedicatedTarget(input: unknown, approval: unknown) {
  const record = requireRecord(approval, ["scope", "target", "identity", "roles"], "separate target approval");
  if (record.scope !== "dedicated-postgres-integration") {
    throw new Error("Invalid separate target approval scope.");
  }
  const approved = readTarget(record.target);
  const identity = readIdentity(record.identity);
  const roles = requireRecord(record.roles, ["migration", "runtime"], "approved roles");
  const migrationUser = readApprovedRole(roles.migration, "migration", approved.database, identity.databaseOwner);
  const runtimeUser = readApprovedRole(roles.runtime, "runtime", approved.database, identity.databaseOwner);

  const config = requireRecord(input, ["target", "migration", "runtime"], "integration configuration");
  const requested = readTarget(config.target);
  if (requested.host !== approved.host || requested.port !== approved.port || requested.database !== approved.database) {
    throw new Error("Integration target does not match separate approval.");
  }
  if (readPassword(config.migration, migrationUser) === readPassword(config.runtime, runtimeUser)) {
    throw new Error("Migration and runtime credentials must be distinct.");
  }

  // Return a snapshot of non-credential inputs. Live attestation is still required.
  return Object.freeze({
    target: Object.freeze(approved),
    identity: Object.freeze(identity),
    roles: Object.freeze({ migration: migrationUser, runtime: runtimeUser }),
  });
}

export function verifyDedicatedSession(
  prepared: ReturnType<typeof prepareDedicatedTarget>,
  purpose: "migration" | "runtime",
  observation: unknown,
): void {
  if (purpose !== "migration" && purpose !== "runtime") {
    throw new Error("Invalid integration session purpose.");
  }
  const { target, identity, sessionUser, currentUser } = requireRecord(
    observation, ["target", "identity", "sessionUser", "currentUser"], "integration session evidence",
  );
  const observedTarget = readTarget(target);
  const observedIdentity = readIdentity(identity);
  const role = prepared.roles[purpose];

  if (
    observedTarget.host !== prepared.target.host ||
    observedTarget.port !== prepared.target.port ||
    observedTarget.database !== prepared.target.database ||
    observedIdentity.systemIdentifier !== prepared.identity.systemIdentifier ||
    observedIdentity.databaseOid !== prepared.identity.databaseOid ||
    observedIdentity.databaseOwner !== prepared.identity.databaseOwner ||
    observedIdentity.marker !== prepared.identity.marker ||
    sessionUser !== role || currentUser !== role
  ) {
    throw new Error("Integration session evidence does not match the approved target and login.");
  }
}

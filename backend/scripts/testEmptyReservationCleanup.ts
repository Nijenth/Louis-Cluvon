// Keep this entry point import-free. Static imports run before module code.
throw new Error(
  "This database-dependent test is quarantined. " +
    "The planned npm run test:integration command is not implemented yet. " +
    "See tests/quarantined/README.md for the migration plan.",
);

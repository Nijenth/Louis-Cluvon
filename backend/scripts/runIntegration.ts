// Keep this entry point import-free until the disposable lifecycle is authorized.
throw new Error(
  "Integration tests are disabled. Step 2A implements safety checks only. " +
    "The disposable PostgreSQL lifecycle requires separate review and authorization. " +
    "See scripts/integration/README.md.",
);

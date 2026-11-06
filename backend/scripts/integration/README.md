# Isolated PostgreSQL integration runner

Steps 2A and 2B contain safety validators, a read-only evidence adapter, and database-free tests. The
`npm run test:integration` entry point always exits with an error before
loading the validators or interpreting any argument. There is no provisioning,
database access, migration, fixture write, process launch, or cleanup code.

## Planned lifecycle

1. Obtain explicit approval for a canonical temporary root, PostgreSQL
   binaries, and the disposable lifecycle. Use an owner-controlled directory
   and an OS adapter that rejects reparse points on every path component.
   Verify the binaries separately. Generate a fresh run ID and nonce, then
   create its directory exclusively.
2. Retain the created directory's volume and file identity in trusted runner
   memory. Write an ownership marker in the new directory. When verifying
   ownership, compare fresh, no-follow filesystem evidence and the marker
   with that in-memory record. Missing evidence and pre-existing paths fail.
3. Initialize and start a fresh PostgreSQL 18 cluster on a dedicated loopback
   endpoint. Attest that the live server belongs to the runner's data
   directory and matches its cluster identity. Use separate bootstrap,
   migration, and test credentials scoped to this cluster.
4. Launch the installed Prisma CLI with a dedicated test config and the
   verified migration endpoint. Use the same verified connection settings
   for checks and writes. Inject generated role credentials only into the
   appropriate child. Apply the checked-in migrations and seed synthetic
   fixtures through the verified test client.
5. Run integration tests against the verified test client. Close clients
   and stop only the attested PostgreSQL process. Verify the approved root,
   directory identity, ownership marker, and absence of unexpected links
   again before removing the run directory. Preserve ambiguous resources
   for manual review.

## Boundaries of the safety helpers

The helpers evaluate supplied evidence. They do not inspect the filesystem
or establish who authorized a run. The future caller must obtain approval
outside environment variables and CLI arguments, use trusted Windows
filesystem observations with volume-scoped identities, and never reconstruct
its ownership expectation from an existing marker. Revalidate immediately
before use and protect against path replacement between inspection and use.
Node's symlink check alone is insufficient evidence for arbitrary Windows
reparse points.

The proposed child environment is built from explicit Windows and run paths.
It does not inherit PATH, application connection strings, PostgreSQL service
settings, dotenv overrides, or Node preload options. The future launcher
must verify the paths, invoke absolute executables, and confirm which
additional non-secret settings the installed tools require. Readiness,
role isolation, subprocess compatibility, and interruption recovery require
separate implementation and verification on an authorized disposable run.

## Windows evidence adapter

Step 2B adds a read-only collector in windowsFilesystem.ts. It walks the
approved drive root and each descendant using a handle-based reader. It
checks each component before opening its child, requires a canonical path
and one local fixed volume, and rejects all reparse points, including
junctions. It collects the chain twice while retaining both sets of handles
and refuses changes in metadata or identity. For owned runs it checks the
in-memory directory identity before reading a size-limited, single-link
marker from its handle. It compares both marker reads and checks the marker
against the Step 2A ownership rules.

The WindowsFilesystemReader interface is the boundary for native evidence.
A provider must open existing objects read-only, with child opens relative
to verified parent handles, and report the canonical path, reparse
attributes, and volume-scoped file ID from the same handle. No native
provider is wired in this step. Node's public fs APIs do not supply this
combination of evidence. Calls without a provider throw before filesystem
I/O. Tests use in-memory fixtures and mocks without creating directories.
See [Node filesystem APIs](https://nodejs.org/docs/latest-v24.x/api/fs.html)
and Microsoft's [file attributes and reparse tags](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_attribute_tag_info)
and [volume-scoped file identity](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info).

Two observations can detect a changed snapshot. They cannot detect every
change that is restored between observations or guarantee what a path
points to after handles close. Before any future write or teardown, review
a native provider, verify owner-controlled ACLs and local volume identity,
and bind the authorized operation to held handles or equivalent OS
protection. Never use a returned snapshot as standalone authority for a
later path-based operation.

The process observer interface describes read-only evidence for an already
existing process. A future implementation must bind PID and creation time
to a held process handle, then verify the executable and data directory.
This step includes no process observer implementation or process launch.

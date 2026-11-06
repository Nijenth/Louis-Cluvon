import { randomBytes } from "node:crypto";
import { win32 } from "node:path";

const runPrefix = "lc-integration-";
const tokenPattern = /^[a-f0-9]{32}$/;

type RunnerConfiguration = Readonly<{
  tempRoot: string;
  postgresBinDirectory: string;
}>;

export type RunnerApproval = RunnerConfiguration & Readonly<{
  scope: "disposable-postgres-run";
}>;

// Future filesystem code must collect this evidence without following links.
export type PathEvidence = Readonly<{
  path: string;
  realPath: string;
  kind: "directory" | "file" | "other";
  isReparsePoint: boolean;
  fileIdentity: string;
  linkCount: number;
}>;

export type RunDirectory = Readonly<{ path: string; runId: string }>;

export type RunOwnership = Readonly<{
  runId: string;
  nonce: string;
  directoryPath: string;
  directoryIdentity: string;
}>;

function validateWindowsPath(path: unknown, allowVolumeRoot = false): asserts path is string {
  if (typeof path !== "string" || !/^[A-Za-z]:\\/.test(path)) {
    throw new Error("Expected an absolute Windows drive path.");
  }

  const relativePath = path.slice(3);
  if (allowVolumeRoot && relativePath === "") {
    return;
  }

  for (const segment of relativePath.split("\\")) {
    const stem = segment.split(".")[0].trimEnd();
    if (
      !segment ||
      /[<>:"/|?*\u0000-\u001f]/.test(segment) ||
      /[ .]$/.test(segment) ||
      /^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³])$/i.test(stem)
    ) {
      throw new Error("Windows path contains an unsafe component.");
    }
  }
}

export function validateRunnerConfiguration(
  input: unknown,
  approval: RunnerApproval | undefined,
): RunnerConfiguration {
  if (!input || typeof input !== "object" || Reflect.ownKeys(input).length !== 2 ||
      !Object.hasOwn(input, "tempRoot") || !Object.hasOwn(input, "postgresBinDirectory")) {
    throw new Error("Expected only the temporary root and PostgreSQL binary directory.");
  }

  const { tempRoot, postgresBinDirectory } = input as Record<string, unknown>;
  validateWindowsPath(tempRoot);
  validateWindowsPath(postgresBinDirectory);

  if (
    approval?.scope !== "disposable-postgres-run" ||
    approval.tempRoot !== tempRoot ||
    approval.postgresBinDirectory !== postgresBinDirectory
  ) {
    throw new Error("Explicit approval for this temporary root and binary directory is required.");
  }
  return { tempRoot, postgresBinDirectory };
}

export function createRunIdentity(): Readonly<{ runId: string; nonce: string }> {
  return {
    runId: randomBytes(16).toString("hex"),
    nonce: randomBytes(16).toString("hex"),
  };
}

export function windowsPathAncestry(path: string): readonly string[] {
  validateWindowsPath(path);
  const ancestors = [path];
  while (win32.dirname(ancestors[0]) !== ancestors[0]) {
    ancestors.unshift(win32.dirname(ancestors[0]));
  }
  return ancestors;
}

export function verifyPathComponent(
  expected: string,
  observation: PathEvidence | undefined,
  kind: "directory" | "file",
): void {
  if (
    !observation ||
    observation.path !== expected ||
    observation.realPath !== expected ||
    observation.isReparsePoint !== false ||
    observation.kind !== kind ||
    typeof observation.fileIdentity !== "string" ||
    !observation.fileIdentity ||
    !Number.isSafeInteger(observation.linkCount) ||
    observation.linkCount < 1 ||
    (kind === "file" && observation.linkCount !== 1)
  ) {
    throw new Error("Filesystem evidence does not identify an ordinary, canonical path.");
  }
}

function verifyPathChain(
  path: string,
  evidence: readonly PathEvidence[],
  finalKind: "directory" | "file",
): void {
  const ancestors = windowsPathAncestry(path);
  if (evidence.length !== ancestors.length) {
    throw new Error("Filesystem evidence is missing or has unexpected entries.");
  }
  for (const [index, expected] of ancestors.entries()) {
    const kind = index === ancestors.length - 1 ? finalKind : "directory";
    verifyPathComponent(expected, evidence[index], kind);
  }
}

export function planRunDirectory(
  input: unknown,
  approval: RunnerApproval | undefined,
  runId: string,
  rootEvidence: readonly PathEvidence[],
  destination: "missing" | "present" | "unknown",
): RunDirectory {
  if (!tokenPattern.test(runId)) {
    throw new Error("Invalid integration run identifier.");
  }
  const config = validateRunnerConfiguration(input, approval);
  verifyPathChain(config.tempRoot, rootEvidence, "directory");
  if (destination !== "missing") {
    throw new Error("The run directory must be confirmed absent before exclusive creation.");
  }
  return { path: win32.join(config.tempRoot, runPrefix + runId), runId };
}

export function getRunMarkerPath(run: RunDirectory): string {
  validateWindowsPath(run.path);
  if (!tokenPattern.test(run.runId) || win32.basename(run.path) !== runPrefix + run.runId) {
    throw new Error("Run directory does not match its identifier.");
  }
  return win32.join(run.path, "owner.json");
}

export function verifyRunOwnership(
  run: RunDirectory,
  expected: RunOwnership,
  marker: unknown,
  evidence: readonly PathEvidence[],
): void {
  verifyPathChain(getRunMarkerPath(run), evidence, "file");

  // The expectation comes from this runner's memory after exclusive
  // creation. A marker read from disk cannot establish ownership by itself.
  if (!marker || typeof marker !== "object" ||
      !Object.hasOwn(marker, "runId") || !Object.hasOwn(marker, "nonce")) {
    throw new Error("Run ownership marker is missing or invalid.");
  }
  const observed = marker as Record<string, unknown>;
  if (
    expected.directoryPath !== run.path ||
    expected.runId !== run.runId ||
    observed.runId !== expected.runId ||
    !tokenPattern.test(expected.nonce) ||
    observed.nonce !== expected.nonce ||
    !expected.directoryIdentity ||
    evidence.at(-2)?.fileIdentity !== expected.directoryIdentity
  ) {
    throw new Error("Run ownership proof does not match this runner.");
  }
}

export function buildChildEnvironment(
  windowsDirectory: string,
  runDirectory: string,
): Record<string, string> {
  validateWindowsPath(windowsDirectory);
  validateWindowsPath(runDirectory);

  // Construct from explicit inputs so Windows case variants of ambient
  // credential, dotenv, and Node preload variables cannot leak through.
  return {
    SystemRoot: windowsDirectory,
    TEMP: runDirectory,
    TMP: runDirectory,
    NODE_ENV: "test",
  };
}

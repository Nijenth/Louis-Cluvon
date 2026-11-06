import { isDeepStrictEqual } from "node:util";
import { win32 } from "node:path";

import {
  getRunMarkerPath,
  validateRunnerConfiguration,
  verifyPathComponent,
  verifyRunOwnership,
  windowsPathAncestry,
  type PathEvidence,
  type RunDirectory,
  type RunnerApproval,
  type RunOwnership,
} from "./safety.js";

export type WindowsObservation = PathEvidence & Readonly<{
  volumeIdentity: string;
  isLocalFixedVolume: boolean;
}>;

// The provider must open existing objects read-only, without following any
// reparse point, and obtain metadata and marker bytes from the same handle.
export interface WindowsReadHandle {
  observe(): Promise<WindowsObservation>;
  openChild(name: string): Promise<WindowsReadHandle>;
  readUtf8(maxBytes: number): Promise<string>;
  close(): Promise<void>;
}

export interface WindowsFilesystemReader {
  openVolumeRoot(path: string): Promise<WindowsReadHandle>;
}

const markerMaxBytes = 4096;

async function readChain(
  reader: WindowsFilesystemReader,
  paths: readonly string[],
  finalKind: "directory" | "file",
  opened: WindowsReadHandle[],
) {
  const evidence: WindowsObservation[] = [];
  let handle = await reader.openVolumeRoot(paths[0]);

  for (const [index, path] of paths.entries()) {
    opened.push(handle);
    const observation = { ...await handle.observe() };
    const isLeaf = index === paths.length - 1;
    verifyPathComponent(path, observation, isLeaf ? finalKind : "directory");
    if (
      observation.isLocalFixedVolume !== true ||
      typeof observation.volumeIdentity !== "string" ||
      !observation.volumeIdentity ||
      (index > 0 && observation.volumeIdentity !== evidence[0].volumeIdentity)
    ) {
      throw new Error("Filesystem evidence must stay on one local fixed volume.");
    }
    evidence.push(observation);
    if (!isLeaf) {
      handle = await handle.openChild(win32.basename(paths[index + 1]));
    }
  }
  return { evidence, handle };
}

async function readStablePath<T>(
  path: string,
  finalKind: "directory" | "file",
  reader: WindowsFilesystemReader | undefined,
  read: (entry: Awaited<ReturnType<typeof readChain>>) => Promise<T>,
): Promise<T> {
  if (!reader) {
    throw new Error("Handle-based Windows filesystem evidence is unavailable.");
  }

  const paths = windowsPathAncestry(path);
  const opened: WindowsReadHandle[] = [];
  try {
    // Keep both chains open until comparison so observations are bound to
    // open objects even when a path is renamed or replaced between reads.
    const first = await readChain(reader, paths, finalKind, opened);
    const firstValue = await read(first);
    const second = await readChain(reader, paths, finalKind, opened);
    if (!isDeepStrictEqual(first.evidence, second.evidence)) {
      throw new Error("Filesystem evidence changed between reads.");
    }
    const secondValue = await read(second);
    if (!isDeepStrictEqual(firstValue, secondValue)) {
      throw new Error("Filesystem contents changed between reads.");
    }
    return secondValue;
  } finally {
    let failed = false;
    for (const handle of opened.reverse()) {
      try {
        await handle.close();
      } catch {
        failed = true;
      }
    }
    if (failed) {
      throw new Error("Could not release all filesystem evidence handles.");
    }
  }
}

export async function collectApprovedTempRoot(
  input: unknown,
  approval: RunnerApproval | undefined,
  reader?: WindowsFilesystemReader,
): Promise<readonly PathEvidence[]> {
  const config = validateRunnerConfiguration(input, approval);
  return readStablePath(config.tempRoot, "directory", reader, async ({ evidence }) => evidence);
}

export async function collectOwnedRun(
  input: unknown,
  approval: RunnerApproval | undefined,
  run: RunDirectory,
  expected: RunOwnership,
  reader?: WindowsFilesystemReader,
): Promise<readonly PathEvidence[]> {
  const config = validateRunnerConfiguration(input, approval);
  const markerPath = getRunMarkerPath(run);
  if (
    win32.dirname(run.path) !== config.tempRoot ||
    run.path !== expected.directoryPath ||
    run.runId !== expected.runId
  ) {
    throw new Error("Run is outside the approved root or ownership expectation.");
  }

  const result = await readStablePath(markerPath, "file", reader, async ({ evidence, handle }) => {
    if (evidence.at(-2)?.fileIdentity !== expected.directoryIdentity) {
      throw new Error("Run directory identity does not match this runner.");
    }
    const text = await handle.readUtf8(markerMaxBytes);
    if (Buffer.byteLength(text, "utf8") > markerMaxBytes) {
      throw new Error("Run ownership marker exceeds the size limit.");
    }
    return { evidence, text };
  });

  let marker: unknown;
  try {
    marker = JSON.parse(result.text);
  } catch {
    throw new Error("Run ownership marker is not valid JSON.");
  }
  verifyRunOwnership(run, expected, marker, result.evidence);
  return result.evidence;
}

// A future observer must bind all fields to one process handle. PID alone
// can be reused. The interface provides observation only.
export type WindowsProcessOwnershipEvidence = Readonly<{
  pid: number;
  creationTime: string;
  executablePath: string;
  executableIdentity: string;
  dataDirectoryPath: string;
  dataDirectoryIdentity: string;
}>;

export interface WindowsProcessObserver {
  observeExistingProcess(pid: number): Promise<WindowsProcessOwnershipEvidence | undefined>;
}

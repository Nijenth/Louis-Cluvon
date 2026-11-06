import { describe, expect, it } from "vitest";

import {
  buildChildEnvironment,
  createRunIdentity,
  planRunDirectory,
  validateRunnerConfiguration,
  verifyRunOwnership,
  type PathEvidence,
  type RunnerApproval,
} from "../scripts/integration/safety.js";

const config = {
  tempRoot: "C:\\Sandbox\\Runs",
  postgresBinDirectory: "C:\\Program Files\\PostgreSQL\\18\\bin",
};
const approval: RunnerApproval = { ...config, scope: "disposable-postgres-run" };
const runId = "1".repeat(32);
const nonce = "2".repeat(32);

function directory(path: string, fileIdentity: string): PathEvidence {
  return { path, realPath: path, kind: "directory", fileIdentity, isReparsePoint: false, linkCount: 1 };
}

const rootEvidence = [
  directory("C:\\", "volume"),
  directory("C:\\Sandbox", "parent"),
  directory(config.tempRoot, "root"),
];

const run = { runId, path: config.tempRoot + "\\lc-integration-" + runId };
const marker = { runId, nonce };
const expected = { ...marker, directoryPath: run.path, directoryIdentity: "run" };
const markerEvidence: PathEvidence = {
  ...directory(run.path + "\\owner.json", "marker"),
  kind: "file",
};
const ownershipEvidence = [...rootEvidence, directory(run.path, "run"), markerEvidence];

describe("runner configuration", () => {
  it("accepts only paths covered by explicit approval", () => {
    expect(validateRunnerConfiguration(config, approval)).toEqual(config);
    expect(() => validateRunnerConfiguration(config, undefined)).toThrow(/approval/i);
    expect(() => validateRunnerConfiguration(config, { ...approval, tempRoot: "C:\\Other" }))
      .toThrow(/approval/i);
    expect(() => validateRunnerConfiguration(config, { ...approval, postgresBinDirectory: "C:\\Other" }))
      .toThrow(/approval/i);
  });

  it.each([
    "",
    "C:\\",
    "C:relative",
    "\\rooted",
    "\\\\server\\share\\path",
    "\\\\?\\C:\\Sandbox\\Runs",
    "\\\\.\\C:\\Sandbox\\Runs",
    "C:/Sandbox/Runs",
    "C:\\Sandbox\\..\\Runs",
    "C:\\Sandbox\\.\\Runs",
    "C:\\Sandbox\\Runs\\",
    "C:\\Sandbox\\\\Runs",
    "C:\\Sandbox\\Runs.",
    "C:\\Sandbox\\Runs ",
    "C:\\Sandbox\\Runs:stream",
    "C:\\Sandbox\\NUL.txt",
    "C:\\Sandbox\\COM¹",
    "C:\\Sandbox\\Ru\nns",
  ])("rejects unsafe Windows path %j even with matching approval", (tempRoot) => {
    const input = { ...config, tempRoot };
    expect(() => validateRunnerConfiguration(input, { ...approval, tempRoot })).toThrow(/path/i);
  });

  it.each(["databaseUrl", "shadowDatabaseUrl", "port", "reuseCluster", "authorized"])(
    "rejects unexpected configuration key %s",
    (key) => {
      expect(() => validateRunnerConfiguration({ ...config, [key]: "synthetic" }, approval))
        .toThrow(/expected only/i);
    },
  );
});

describe("run directory and ownership", () => {
  it("creates separate random run IDs and ownership nonces", () => {
    const first = createRunIdentity();
    const second = createRunIdentity();
    const tokens = [first.runId, first.nonce, second.runId, second.nonce];
    expect(tokens.every((token) => /^[a-f0-9]{32}$/.test(token))).toBe(true);
    expect(new Set(tokens).size).toBe(4);
  });

  it("plans an exact child only when approved and confirmed absent", () => {
    expect(planRunDirectory(config, approval, runId, rootEvidence, "missing")).toEqual(run);
    expect(() => planRunDirectory(config, undefined, runId, rootEvidence, "missing"))
      .toThrow(/approval/i);
    expect(() => planRunDirectory(config, approval, "..\\elsewhere", rootEvidence, "missing"))
      .toThrow(/identifier/i);
  });

  it.each(["present", "unknown"] as const)("refuses a destination that is %s", (destination) => {
    expect(() => planRunDirectory(config, approval, runId, rootEvidence, destination))
      .toThrow(/confirmed absent/i);
  });

  it("requires evidence for every ancestor", () => {
    expect(() => planRunDirectory(config, approval, runId, rootEvidence.slice(1), "missing"))
      .toThrow(/evidence/i);
  });

  it.each([
    { isReparsePoint: true },
    { realPath: "C:\\Different" },
    { path: "C:\\Different" },
    { kind: "other" as const },
    { fileIdentity: "" },
  ])("rejects unsafe ancestor evidence %j", (change) => {
    const observations = [rootEvidence[0], { ...rootEvidence[1], ...change }, rootEvidence[2]];
    expect(() => planRunDirectory(config, approval, runId, observations, "missing"))
      .toThrow(/evidence/i);
  });

  it("accepts fresh evidence matching the runner's ownership expectation", () => {
    expect(() => verifyRunOwnership(run, expected, marker, ownershipEvidence)).not.toThrow();
  });

  it.each([null, {}, { ...marker, runId: "3".repeat(32) }, { ...marker, nonce: "3".repeat(32) }])(
    "rejects an invalid or foreign marker %j",
    (foreignMarker) => {
      expect(() => verifyRunOwnership(run, expected, foreignMarker, ownershipEvidence))
        .toThrow(/ownership/i);
    },
  );

  it("rejects a replaced directory, even with the original marker", () => {
    const observations = [...rootEvidence, directory(run.path, "replacement"), markerEvidence];
    expect(() => verifyRunOwnership(run, expected, marker, observations)).toThrow(/ownership/i);
    expect(() => verifyRunOwnership(run, { ...expected, directoryPath: "C:\\Other" }, marker, ownershipEvidence))
      .toThrow(/ownership/i);
  });

  it.each([{ isReparsePoint: true }, { linkCount: 2 }, { kind: "directory" as const }])(
    "rejects unexpected marker filesystem evidence %j",
    (change) => {
      const observations = [...ownershipEvidence.slice(0, -1), { ...markerEvidence, ...change }];
      expect(() => verifyRunOwnership(run, expected, marker, observations)).toThrow(/evidence/i);
    },
  );
});

describe("isolated child environment", () => {
  it("constructs only the four approved variables", () => {
    expect(buildChildEnvironment("C:\\Windows", run.path)).toEqual({
      SystemRoot: "C:\\Windows",
      TEMP: run.path,
      TMP: run.path,
      NODE_ENV: "test",
    });
  });

  it("rejects an unqualified child working path", () => {
    expect(() => buildChildEnvironment("C:\\Windows", "..\\Runs")).toThrow(/path/i);
  });
});

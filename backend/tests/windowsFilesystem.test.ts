import { describe, expect, it, vi } from "vitest";
import { win32 } from "node:path";

import {
  collectApprovedTempRoot,
  collectOwnedRun,
  type WindowsFilesystemReader,
  type WindowsObservation,
  type WindowsReadHandle,
} from "../scripts/integration/windowsFilesystem.js";
import type { RunnerApproval } from "../scripts/integration/safety.js";

const config = {
  tempRoot: "C:\\Sandbox\\Runs",
  postgresBinDirectory: "C:\\Postgres\\bin",
};
const approval: RunnerApproval = { ...config, scope: "disposable-postgres-run" };
const runId = "1".repeat(32);
const nonce = "2".repeat(32);
const run = { path: config.tempRoot + "\\lc-integration-" + runId, runId };
const markerPath = run.path + "\\owner.json";
const expected = { runId, nonce, directoryPath: run.path, directoryIdentity: "volume:run" };
const marker = JSON.stringify({ runId, nonce });

function fixture(
  adjust: (entry: WindowsObservation, pass: number) => WindowsObservation = (entry) => entry,
  content = () => marker,
) {
  const opened: string[] = [];
  const closed: string[] = [];
  const readUtf8 = vi.fn(async (_maxBytes: number) => content());
  let pass = 0;

  function open(path: string): WindowsReadHandle {
    const currentPass = pass;
    opened.push(path);
    return {
      observe: async () => adjust({
        path,
        realPath: path,
        kind: path === markerPath ? "file" : "directory",
        isReparsePoint: false,
        fileIdentity: path === run.path ? expected.directoryIdentity : "volume:" + path,
        linkCount: 1,
        volumeIdentity: "volume",
        isLocalFixedVolume: true,
      }, currentPass),
      openChild: async (name) => open(win32.join(path, name)),
      readUtf8,
      close: async () => { closed.push(path); },
    };
  }

  const reader: WindowsFilesystemReader = {
    openVolumeRoot: async (path) => {
      pass += 1;
      return open(path);
    },
  };
  return { reader, opened, closed, readUtf8 };
}

describe("Windows filesystem evidence", () => {
  it("refuses to substitute ordinary Node path checks for missing native evidence", async () => {
    await expect(collectApprovedTempRoot(config, approval)).rejects.toThrow(/evidence is unavailable/i);
    await expect(collectOwnedRun(config, approval, run, expected)).rejects.toThrow(/evidence is unavailable/i);
  });

  it("validates approval and path syntax before opening any handle", async () => {
    const { reader, opened } = fixture();
    await expect(collectApprovedTempRoot(config, undefined, reader)).rejects.toThrow(/approval/i);
    const unsafe = { ...config, tempRoot: "C:\\Sandbox\\..\\Runs" };
    await expect(collectApprovedTempRoot(unsafe, { ...approval, ...unsafe }, reader))
      .rejects.toThrow(/path/i);
    expect(opened).toEqual([]);
  });

  it("reads the full approved chain twice and releases all handles", async () => {
    const { reader, opened, closed, readUtf8 } = fixture();
    const chain = ["C:\\", "C:\\Sandbox", config.tempRoot];
    const evidence = await collectApprovedTempRoot(config, approval, reader);
    expect(evidence.map(({ path }) => path)).toEqual(chain);
    expect(opened).toEqual([...chain, ...chain]);
    expect(closed).toEqual([...opened].reverse());
    expect(readUtf8).not.toHaveBeenCalled();
  });

  it.each([
    { isReparsePoint: true },
    { isReparsePoint: undefined },
    { realPath: "C:\\Elsewhere" },
    { realPath: "C:\\SANDBOX" },
    { isLocalFixedVolume: false },
    { volumeIdentity: "another-volume" },
    { fileIdentity: "" },
  ])("stops before traversing an unsafe ancestor %j", async (change) => {
    const { reader, opened, closed } = fixture((entry) =>
      entry.path === "C:\\Sandbox" ? { ...entry, ...change } as WindowsObservation : entry,
    );
    await expect(collectApprovedTempRoot(config, approval, reader)).rejects.toThrow(/evidence/i);
    expect(opened).toEqual(["C:\\", "C:\\Sandbox"]);
    expect(closed).toEqual([...opened].reverse());
  });

  it("rejects an ancestor replaced at the same canonical path", async () => {
    const { reader, opened, closed } = fixture((entry, pass) =>
      pass === 2 && entry.path === "C:\\Sandbox" ? { ...entry, fileIdentity: "volume:replacement" } : entry,
    );
    await expect(collectApprovedTempRoot(config, approval, reader)).rejects.toThrow(/changed/i);
    expect(closed).toEqual([...opened].reverse());
  });

  it("fails closed when an observation is unavailable and closes opened handles", async () => {
    const { reader, opened, closed } = fixture((entry) => {
      if (entry.path === "C:\\Sandbox") {
        throw new Error("Access denied");
      }
      return entry;
    });
    await expect(collectApprovedTempRoot(config, approval, reader)).rejects.toThrow("Access denied");
    expect(closed).toEqual([...opened].reverse());
  });
});

describe("Windows run ownership", () => {
  it("verifies a bounded marker read on both chains", async () => {
    const { reader, readUtf8 } = fixture();
    const evidence = await collectOwnedRun(config, approval, run, expected, reader);
    expect(evidence.at(-1)?.path).toBe(markerPath);
    expect(readUtf8.mock.calls).toEqual([[4096], [4096]]);
  });

  it("rejects a sibling path even when the supplied ownership record agrees", async () => {
    const { reader, opened } = fixture();
    const moved = { ...run, path: run.path.replace("\\Runs\\", "\\Runs-other\\") };
    await expect(collectOwnedRun(config, approval, moved, { ...expected, directoryPath: moved.path }, reader))
      .rejects.toThrow(/outside the approved root/i);
    expect(opened).toEqual([]);
  });

  it("rejects a mismatched run directory identity before reading marker bytes", async () => {
    const { reader, readUtf8 } = fixture();
    await expect(collectOwnedRun(config, approval, run, { ...expected, directoryIdentity: "foreign" }, reader))
      .rejects.toThrow(/directory identity/i);
    expect(readUtf8).not.toHaveBeenCalled();
  });

  it.each([{ isReparsePoint: true }, { linkCount: 2 }, { kind: "directory" as const }])(
    "refuses to read unsafe marker %j",
    async (change) => {
      const { reader, readUtf8 } = fixture((entry) =>
        entry.path === markerPath ? { ...entry, ...change } : entry,
      );
      await expect(collectOwnedRun(config, approval, run, expected, reader)).rejects.toThrow(/evidence/i);
      expect(readUtf8).not.toHaveBeenCalled();
    },
  );

  it("rejects marker replacement with identical contents", async () => {
    const { reader } = fixture((entry, pass) =>
      pass === 2 && entry.path === markerPath ? { ...entry, fileIdentity: "volume:new-marker" } : entry,
    );
    await expect(collectOwnedRun(config, approval, run, expected, reader)).rejects.toThrow(/evidence changed/i);
  });

  it("rejects content changes on a stable file identity", async () => {
    const { reader, readUtf8 } = fixture();
    readUtf8.mockResolvedValueOnce(marker).mockResolvedValueOnce(marker + " ");
    await expect(collectOwnedRun(config, approval, run, expected, reader)).rejects.toThrow(/contents changed/i);
  });

  it.each([
    ["invalid JSON", "not-json", /valid JSON/i],
    ["foreign marker", JSON.stringify({ runId, nonce: "3".repeat(32) }), /ownership proof/i],
    ["oversized marker", "x".repeat(4097), /size limit/i],
  ] as const)("rejects %s", async (_label, content, message) => {
    const { reader } = fixture(undefined, () => content);
    await expect(collectOwnedRun(config, approval, run, expected, reader)).rejects.toThrow(message);
  });
});

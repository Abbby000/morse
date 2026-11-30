import { expect, test } from "bun:test";
import {
  createCoreRuntime,
  reloadCoreRuntime,
  startCoreRuntimeReload,
  type CoreRuntime,
} from "./runtime";

const DEBOUNCE_WAIT_MS = 300;

function toolNamed(runtime: CoreRuntime, name: string) {
  const tool = runtime.tools.find((entry) => entry.name === name);
  if (!tool) throw new Error(`no tool named "${name}"`);
  return tool;
}

test("reloading instructions.ts changes only the target runtime", async () => {
  const target = createCoreRuntime();
  const other = createCoreRuntime();
  const otherInstructions = other.instructions;
  const otherTools = other.tools;
  const otherVersion = other.version;
  const reports: string[] = [];

  await Bun.sleep(DEBOUNCE_WAIT_MS);
  const reloaded = await reloadCoreRuntime(
    target,
    "instructions.ts",
    (what) => {
      reports.push(what);
    },
  );

  expect(reloaded).toBe(true);
  expect(reports).toEqual(["instructions.ts"]);
  expect(target.instructions).not.toBe(otherInstructions);
  expect(target.instructions("git-bash")).toContain("morse");
  expect(other.instructions).toBe(otherInstructions);
  expect(target.tools).toBe(otherTools);
  expect(target.version).toBe(otherVersion);
});

test("reloading tools/read.ts rebuilds only the target runtime's read tool", async () => {
  const target = createCoreRuntime();
  const other = createCoreRuntime();
  const readBefore = toolNamed(target, "read");
  const targetOthers = target.tools.filter((entry) => entry.name !== "read");
  const otherTools = other.tools;
  const otherRead = toolNamed(other, "read");
  const otherVersion = other.version;
  const reports: string[] = [];

  await Bun.sleep(DEBOUNCE_WAIT_MS);
  const reloaded = await reloadCoreRuntime(target, "tools/read.ts", (what) => {
    reports.push(what);
  });

  expect(reloaded).toBe(true);
  expect(reports).toEqual(["tools/read.ts"]);
  expect(target.version).toBe(otherVersion + 1);

  const readAfter = toolNamed(target, "read");
  expect(readAfter).not.toBe(readBefore);
  expect(readAfter.name).toBe("read");
  expect(readAfter.description).toBe(readBefore.description);
  for (const entry of targetOthers) {
    expect(toolNamed(target, entry.name)).toBe(entry);
  }
  expect(target.tools.length).toBe(targetOthers.length + 1);

  expect(other.tools).toBe(otherTools);
  expect(toolNamed(other, "read")).toBe(otherRead);
  expect(other.version).toBe(otherVersion);
});

test("unknown files change no runtime and report nothing", async () => {
  const target = createCoreRuntime();
  const other = createCoreRuntime();
  const targetTools = target.tools;
  const targetInstructions = target.instructions;
  const targetVersion = target.version;
  const otherTools = other.tools;
  const otherInstructions = other.instructions;
  const otherVersion = other.version;
  const reports: string[] = [];

  await Bun.sleep(DEBOUNCE_WAIT_MS);
  for (const name of ["README.md", "unknown.ts", "tools/unknown.ts"]) {
    const reloaded = await reloadCoreRuntime(target, name, (what) => {
      reports.push(what);
    });
    expect(reloaded).toBe(false);
  }

  expect(reports).toEqual([]);
  expect(target.tools).toBe(targetTools);
  expect(target.instructions).toBe(targetInstructions);
  expect(target.version).toBe(targetVersion);
  expect(other.tools).toBe(otherTools);
  expect(other.instructions).toBe(otherInstructions);
  expect(other.version).toBe(otherVersion);
});

test("an injected watcher drives reload and reports an unavailable watch", async () => {
  const target = createCoreRuntime();
  const reports: string[] = [];
  let fire: ((filename: string) => void) | undefined;
  let closed = false;
  let watched = "";
  const stop = startCoreRuntimeReload(
    target,
    (what) => {
      reports.push(what);
    },
    (directory, onChange) => {
      watched = directory;
      fire = onChange;
      return () => {
        closed = true;
      };
    },
  );

  expect(watched).toContain("core");
  await Bun.sleep(DEBOUNCE_WAIT_MS);
  fire?.("tools\\list.ts");
  const deadline = Date.now() + 1000;
  while (reports.length === 0 && Date.now() < deadline) {
    await Bun.sleep(10);
  }
  expect(reports).toEqual(["tools/list.ts"]);
  stop();
  expect(closed).toBe(true);

  const failures: string[] = [];
  startCoreRuntimeReload(
    target,
    (what) => failures.push(what),
    () => {
      throw new Error("no fs watch");
    },
  );
  expect(failures[0]).toContain("hot reload unavailable");
});

test("test files are never reloaded", async () => {
  const target = createCoreRuntime();
  const other = createCoreRuntime();
  const targetTools = target.tools;
  const targetInstructions = target.instructions;
  const targetVersion = target.version;
  const otherTools = other.tools;
  const otherInstructions = other.instructions;
  const otherVersion = other.version;
  const reports: string[] = [];

  await Bun.sleep(DEBOUNCE_WAIT_MS);
  for (const name of [
    "auth.test.ts",
    "provider.test.ts",
    "instructions.test.ts",
    "tools/read.test.ts",
  ]) {
    const reloaded = await reloadCoreRuntime(target, name, (what) => {
      reports.push(what);
    });
    expect(reloaded).toBe(false);
  }

  expect(reports).toEqual([]);
  expect(target.tools).toBe(targetTools);
  expect(target.instructions).toBe(targetInstructions);
  expect(target.version).toBe(targetVersion);
  expect(other.tools).toBe(otherTools);
  expect(other.instructions).toBe(otherInstructions);
  expect(other.version).toBe(otherVersion);
});

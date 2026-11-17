import { expect, test } from "bun:test";
import { hot, reloadModule } from "./hot";

/**
 * The hot slot is global, so every test restores what it changed. The reload
 * debounce is keyed by file name and ignores a second reload of the same name
 * within 250ms, so the reload tests wait past that window first.
 */
type HotState = {
  tools: readonly (typeof hot.tools)[number][];
  instructions: typeof hot.instructions;
  toolsVersion: number;
  requestTurn: typeof hot.requestTurn;
};

function snapshot(): HotState {
  return {
    tools: hot.tools,
    instructions: hot.instructions,
    toolsVersion: hot.toolsVersion,
    requestTurn: hot.requestTurn,
  };
}

function restore(state: HotState): void {
  hot.tools = state.tools;
  hot.instructions = state.instructions;
  hot.toolsVersion = state.toolsVersion;
  hot.requestTurn = state.requestTurn;
}

function toolNamed(name: string) {
  const tool = hot.tools.find((entry) => entry.name === name);
  if (!tool) throw new Error(`no tool named "${name}"`);
  return tool;
}

test("reloading instructions.ts replaces hot.instructions with the new implementation", async () => {
  const before = snapshot();
  const reports: string[] = [];

  try {
    await Bun.sleep(300);
    const reloaded = await reloadModule("instructions.ts", (what) => {
      reports.push(what);
    });

    expect(reloaded).toBe(true);
    expect(reports).toEqual(["instructions.ts"]);
    expect(hot.instructions).not.toBe(before.instructions);
    expect(hot.instructions("git-bash")).toContain("morse");
  } finally {
    restore(before);
  }
});

test("reloading tools/read.ts rebuilds that tool, bumps the tool version, and leaves the other tools alone", async () => {
  const before = snapshot();
  const readBefore = toolNamed("read");
  const othersBefore = hot.tools.filter((entry) => entry.name !== "read");
  const reports: string[] = [];

  try {
    await Bun.sleep(300);
    const reloaded = await reloadModule("tools/read.ts", (what) => {
      reports.push(what);
    });

    expect(reloaded).toBe(true);
    expect(reports).toEqual(["tools/read.ts"]);
    expect(hot.toolsVersion).toBe(before.toolsVersion + 1);

    const readAfter = toolNamed("read");
    expect(readAfter).not.toBe(readBefore);
    expect(readAfter.name).toBe("read");
    expect(readAfter.description).toBe(readBefore.description);

    for (const other of othersBefore) {
      expect(toolNamed(other.name)).toBe(other);
    }
    expect(hot.tools.length).toBe(before.tools.length);
  } finally {
    restore(before);
  }
});

test("a file that is not a reloadable module reports nothing and changes nothing", async () => {
  const before = snapshot();
  const reports: string[] = [];

  try {
    for (const name of ["README.md", "unknown.ts", "tools/unknown.ts"]) {
      const reloaded = await reloadModule(name, (what) => {
        reports.push(what);
      });

      expect(reloaded).toBe(false);
      expect(hot.tools).toBe(before.tools);
      expect(hot.instructions).toBe(before.instructions);
      expect(hot.toolsVersion).toBe(before.toolsVersion);
      expect(hot.requestTurn).toBe(before.requestTurn);
    }
    expect(reports).toEqual([]);
  } finally {
    restore(before);
  }
});

test("a test file is never reloaded", async () => {
  const before = snapshot();
  const reports: string[] = [];

  try {
    for (const name of [
      "auth.test.ts",
      "provider.test.ts",
      "instructions.test.ts",
      "tools/read.test.ts",
    ]) {
      const reloaded = await reloadModule(name, (what) => {
        reports.push(what);
      });

      expect(reloaded).toBe(false);
      expect(hot.tools).toBe(before.tools);
      expect(hot.instructions).toBe(before.instructions);
      expect(hot.toolsVersion).toBe(before.toolsVersion);
      expect(hot.requestTurn).toBe(before.requestTurn);
    }
    expect(reports).toEqual([]);
  } finally {
    restore(before);
  }
});

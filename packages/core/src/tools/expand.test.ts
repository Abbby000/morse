import { describe, expect, test } from "bun:test";
import { absolutePath, type ToolContext } from "../agent/types";
import { findTool, runTool, TOOLS, toolNames } from "./index";
import { capToolOutput, createOutputStore } from "./output-cap";

function lines(count: number): string {
  return Array.from({ length: count }, (_, index) => `line-${index}`).join(
    "\n",
  );
}

function referenceIn(output: string): string {
  const match = output.match(/tool-output:[^\s\]]+/);
  if (match === null) throw new Error("no expand reference in capped output");
  return match[0];
}

function context(): ToolContext {
  return {
    cwd: absolutePath("C:/work"),
    shell: "git-bash",
    signal: new AbortController().signal,
    approve: async () => true,
    fs: {
      readFile: async () => Buffer.from(""),
      writeFile: async () => {},
      lstat: async () => ({
        isDirectory: () => false,
        isSymbolicLink: () => false,
      }),
      readdir: async () => [],
      realpath: async (path) => path,
      join: (dir, name) => `${dir}/${name}`,
    },
    runner: {
      run: async () => ({ ok: true, output: "" }),
    },
  };
}

describe("expand tool", () => {
  test("returns the full text behind a capped reference, past the initial cap", async () => {
    const store = createOutputStore();
    const full = lines(5000);

    const capped = capToolOutput(
      { ok: true, output: full },
      { store, maxChars: 1000 },
    );
    expect(capped.ok).toBe(true);
    if (!capped.ok) return;
    expect(capped.output).not.toContain("line-2500");
    const ref = referenceIn(capped.output);

    const result = await runTool(
      "expand",
      { ref },
      { ...context(), outputStore: store, maxToolOutputChars: 100000 },
    );

    expect(result).toEqual({ ok: true, output: full });
    expect(result.ok && result.output).toContain("line-2500");
  });

  test("returns exactly the requested char segment", async () => {
    const store = createOutputStore();
    const full = lines(100);
    const ref = store.put(full);

    const segment = await runTool(
      "expand",
      { ref, start: 5, end: 12 },
      { ...context(), outputStore: store },
    );
    expect(segment).toEqual({ ok: true, output: full.slice(5, 12) });

    const tail = await runTool(
      "expand",
      { ref, start: 5 },
      { ...context(), outputStore: store, maxToolOutputChars: 100000 },
    );
    expect(tail).toEqual({ ok: true, output: full.slice(5) });
  });

  test("errors on an unknown reference instead of returning empty output", async () => {
    const store = createOutputStore();

    const result = await runTool(
      "expand",
      { ref: "tool-output:deadbeef" },
      { ...context(), outputStore: store },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain(
      'unknown expand reference "tool-output:deadbeef"',
    );
  });

  test("errors when no output store is configured", async () => {
    const result = await runTool(
      "expand",
      { ref: "tool-output:deadbeef" },
      context(),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("no output store is configured");
  });

  test("errors on a char range outside the stored text", async () => {
    const store = createOutputStore();
    const ref = store.put(lines(10));

    const result = await runTool(
      "expand",
      { ref, start: 0, end: 100000 },
      { ...context(), outputStore: store },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("invalid char range");
  });

  test("is registered in TOOLS", () => {
    expect(toolNames()).toContain("expand");
    expect(findTool("expand")).toBeDefined();
    expect(TOOLS.some((tool) => tool.name === "expand")).toBe(true);
  });
});

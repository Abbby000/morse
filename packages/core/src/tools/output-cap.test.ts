import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  absolutePath,
  type ToolContext,
  type ToolResult,
} from "../agent/types";
import { defineTool, runToolIn } from "./index";
import {
  capToolOutput,
  createOutputStore,
  expandToolOutput,
} from "./output-cap";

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

const bigTool = (output: string) =>
  defineTool({
    name: "big-output",
    description: "returns a fixed output",
    schema: z.object({}),
    execute: async (): Promise<ToolResult> => ({ ok: true, output }),
  });

describe("capToolOutput", () => {
  test("caps a 5000-line output at the default budget and names an expandable reference", () => {
    const store = createOutputStore();
    const full = lines(5000);

    const result = capToolOutput({ ok: true, output: full }, { store });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output.length).toBeLessThanOrEqual(30000);
    expect(result.output).toContain(
      `[output capped at 30000 of ${full.length} chars; full output available via the expand reference `,
    );
    expect(result.output.startsWith("line-0\n")).toBe(true);
    expect(result.output.endsWith("line-4999")).toBe(true);
    expect(result.output).not.toContain("line-2500");
    expect(expandToolOutput(store, referenceIn(result.output))).toBe(full);
  });

  test("respects a custom char budget", () => {
    const store = createOutputStore();
    const full = lines(5000);

    const result = capToolOutput(
      { ok: true, output: full },
      { store, maxChars: 1000 },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output.length).toBeLessThanOrEqual(1000);
    expect(result.output).toContain(
      `[output capped at 1000 of ${full.length} chars;`,
    );
    expect(expandToolOutput(store, referenceIn(result.output))).toBe(full);
  });

  test("leaves a small output untouched and stores nothing", () => {
    const store = createOutputStore();
    const result = capToolOutput({ ok: true, output: "hello" }, { store });

    expect(result).toEqual({ ok: true, output: "hello" });
    expect(store.expand("tool-output:00000000")).toBeUndefined();
  });

  test("leaves error results untouched no matter the size", () => {
    const store = createOutputStore();
    const longError = "x".repeat(50000);

    expect(capToolOutput({ ok: false, error: longError }, { store })).toEqual({
      ok: false,
      error: longError,
    });
    expect(
      capToolOutput(
        { ok: false, unavailable: "unavailable", error: longError },
        { store },
      ),
    ).toEqual({ ok: false, unavailable: "unavailable", error: longError });
  });

  test("expand returns undefined for an unknown reference", () => {
    const store = createOutputStore();

    expect(expandToolOutput(store, "tool-output:deadbeef")).toBeUndefined();
  });

  test("expand with a range returns exactly the requested chars", () => {
    const store = createOutputStore();
    const full = lines(100);
    const ref = store.put(full);

    expect(expandToolOutput(store, ref, { start: 5, end: 12 })).toBe(
      full.slice(5, 12),
    );
    expect(expandToolOutput(store, ref, { start: 5 })).toBe(full.slice(5));
    expect(expandToolOutput(store, ref, { start: 0, end: full.length })).toBe(
      full,
    );
    expect(expandToolOutput(store, ref, { start: 7, end: 7 })).toBe("");
  });

  test("expand with a range returns undefined for invalid ranges", () => {
    const store = createOutputStore();
    const full = lines(10);
    const ref = store.put(full);

    expect(expandToolOutput(store, ref, { start: -1 })).toBeUndefined();
    expect(expandToolOutput(store, ref, { start: 1.5 })).toBeUndefined();
    expect(expandToolOutput(store, ref, { start: 8, end: 3 })).toBeUndefined();
    expect(
      expandToolOutput(store, ref, { start: 0, end: full.length + 1 }),
    ).toBeUndefined();
    expect(
      expandToolOutput(store, ref, { start: full.length + 1 }),
    ).toBeUndefined();
  });

  test("expand with a range returns undefined for an unknown reference", () => {
    const store = createOutputStore();

    expect(
      expandToolOutput(store, "tool-output:deadbeef", { start: 0, end: 1 }),
    ).toBeUndefined();
  });

  test("putting the same text twice returns the same reference", () => {
    const store = createOutputStore();
    const text = lines(10);

    const first = store.put(text);
    const second = store.put(text);

    expect(second).toBe(first);
    expect(store.expand(first)).toBe(text);
  });
});

describe("runToolIn output capping", () => {
  test("caps a big tool output when the context carries a store", async () => {
    const store = createOutputStore();
    const full = lines(5000);

    const result = await runToolIn(
      [bigTool(full)],
      "big-output",
      {},
      { ...context(), outputStore: store },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output.length).toBeLessThanOrEqual(30000);
    expect(result.output).toContain("[output capped at 30000 of ");
    expect(expandToolOutput(store, referenceIn(result.output))).toBe(full);
  });

  test("honours maxToolOutputChars from the context", async () => {
    const store = createOutputStore();
    const full = lines(5000);

    const result = await runToolIn(
      [bigTool(full)],
      "big-output",
      {},
      {
        ...context(),
        outputStore: store,
        maxToolOutputChars: 1000,
      },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output.length).toBeLessThanOrEqual(1000);
    expect(result.output).toContain(
      `[output capped at 1000 of ${full.length} chars;`,
    );
  });

  test("leaves tool output uncapped when the context carries no store", async () => {
    const full = lines(5000);

    const result = await runToolIn(
      [bigTool(full)],
      "big-output",
      {},
      context(),
    );

    expect(result).toEqual({ ok: true, output: full });
  });

  test("leaves a tool error untouched when the context carries a store", async () => {
    const store = createOutputStore();
    const longError = "x".repeat(50000);
    const failing = defineTool({
      name: "big-output",
      description: "fails with a long error",
      schema: z.object({}),
      execute: async (): Promise<ToolResult> => ({
        ok: false,
        error: longError,
      }),
    });

    const result = await runToolIn(
      [failing],
      "big-output",
      {},
      { ...context(), outputStore: store },
    );

    expect(result).toEqual({ ok: false, error: longError });
  });
});

import { expect, test } from "bun:test";
import { z } from "zod";
import { createCapabilityRegistry, toolCapabilityId } from "../capabilities";
import { absolutePath, type ToolContext } from "../agent/types";
import { defineTool, runToolIn } from "./index";

const tool = defineTool({
  name: "read",
  description: "read a file",
  schema: z.object({ path: z.string() }),
  execute: async () => ({ ok: true, output: "ran" }),
});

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

test("a denied tool capability produces an unavailable result", async () => {
  const id = toolCapabilityId("read");
  if (id === null) throw new Error("bad test id");
  const capabilities = createCapabilityRegistry([
    {
      capability: { id, scope: "fs", description: "read files" },
      allowed: false,
    },
  ]);
  const result = await runToolIn(
    [tool],
    "read",
    { path: "a.ts" },
    { ...context(), capabilities },
  );
  expect(result).toMatchObject({ ok: false, unavailable: "unavailable" });
});

test("a present but empty registry denies every tool without running it", async () => {
  let ran = 0;
  const spy = defineTool({
    name: "read",
    description: "read a file",
    schema: z.object({ path: z.string() }),
    execute: async () => {
      ran += 1;
      return { ok: true, output: "ran" };
    },
  });
  const capabilities = createCapabilityRegistry([]);
  const result = await runToolIn(
    [spy],
    "read",
    { path: "a.ts" },
    { ...context(), capabilities },
  );
  expect(result).toMatchObject({ ok: false, unavailable: "unavailable" });
  expect(ran).toBe(0);
});

test("a registry that grants another tool does not let this one run", async () => {
  const other = toolCapabilityId("write");
  if (other === null) throw new Error("bad test id");
  const capabilities = createCapabilityRegistry([
    {
      capability: { id: other, scope: "fs", description: "write files" },
      allowed: true,
    },
  ]);
  const result = await runToolIn(
    [tool],
    "read",
    { path: "a.ts" },
    { ...context(), capabilities },
  );
  expect(result).toMatchObject({ ok: false, unavailable: "unavailable" });
});

test("a tool with no capability id is denied when a registry is present", async () => {
  let ran = 0;
  const odd = defineTool({
    name: "RecordDecision",
    description: "record a decision",
    schema: z.object({}),
    execute: async () => {
      ran += 1;
      return { ok: true, output: "ran" };
    },
  });
  const granted = toolCapabilityId("read");
  if (granted === null) throw new Error("bad test id");
  const capabilities = createCapabilityRegistry([
    {
      capability: { id: granted, scope: "fs", description: "read files" },
      allowed: true,
    },
  ]);
  const result = await runToolIn(
    [odd],
    "RecordDecision",
    {},
    {
      ...context(),
      capabilities,
    },
  );
  expect(result).toMatchObject({ ok: false, unavailable: "unavailable" });
  expect(ran).toBe(0);
});

test("a tool runs when capability grants are absent", async () => {
  const result = await runToolIn([tool], "read", { path: "a.ts" }, context());
  expect(result).toEqual({ ok: true, output: "ran" });
});

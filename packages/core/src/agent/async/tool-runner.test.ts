import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import { absolutePath, type ToolContext } from "../types";
import { defineTool, type ToolEntry } from "../../tools/index";
import type { AsyncToolRequest } from "../../protocols/async-tool";
import { createAsyncToolScheduler } from "./scheduler";
import { createToolRunner } from "./tool-runner";

let root = "";

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-tool-runner-"));
  await writeFile(join(root, "note.txt"), "alpha\nbeta\n", "utf8");
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
});

function contextFor(
  _request: AsyncToolRequest,
  signal: AbortSignal,
): ToolContext {
  return {
    cwd: absolutePath(root),
    shell: resolveShell(),
    signal,
    approve: async () => true,
    fs: nodeFileSystem(),
    runner: spawnCommandRunner(),
  };
}

const echoTool: ToolEntry = defineTool({
  name: "echo",
  description: "Echoes its text argument.",
  schema: z.object({ text: z.string() }),
  execute: async (args) => ({ ok: true, output: args.text }),
});

function request(overrides: Partial<AsyncToolRequest> = {}): AsyncToolRequest {
  return {
    id: "call-1",
    idempotencyKey: "key-1",
    toolName: "echo",
    args: { text: "hello" },
    concurrencyClass: "read-only",
    timeoutMs: 1000,
    ...overrides,
  };
}

describe("createToolRunner through the scheduler", () => {
  test("executes a tool and resolves with its ToolResult", async () => {
    const scheduler = createAsyncToolScheduler({
      run: createToolRunner({ tools: [echoTool], context: contextFor }),
    });
    const handle = scheduler.submit(request());
    expect(await scheduler.result(handle.id)).toEqual({
      ok: true,
      output: "hello",
    });
    expect(handle.status).toBe("completed");
  });

  test("unknown tool resolves as a ToolResult error, not a rejection", async () => {
    const scheduler = createAsyncToolScheduler({
      run: createToolRunner({ tools: [echoTool], context: contextFor }),
    });
    const handle = scheduler.submit(request({ toolName: "missing" }));
    const result = await scheduler.result(handle.id);
    expect(result).toMatchObject({ ok: false });
    expect(handle.status).toBe("completed");
  });

  test("bad arguments resolve as a correctable ToolResult error", async () => {
    const scheduler = createAsyncToolScheduler({
      run: createToolRunner({ tools: [echoTool], context: contextFor }),
    });
    const handle = scheduler.submit(request({ args: { text: 42 } }));
    const result = await scheduler.result(handle.id);
    expect(result).toMatchObject({ ok: false });
  });

  test("cancelling a queued serial tool call never executes the tool", async () => {
    let executions = 0;
    const counting = defineTool({
      name: "counting",
      description: "Counts executions.",
      schema: z.object({ text: z.string() }),
      execute: async (args) => {
        executions += 1;
        return { ok: true, output: args.text };
      },
    });
    let releaseBlocker!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseBlocker = resolve;
    });
    const blockerTool = defineTool({
      name: "blocker",
      description: "Blocks until released.",
      schema: z.object({}),
      execute: async () => {
        await gate;
        return { ok: true, output: "blocker-done" };
      },
    });
    const scheduler2 = createAsyncToolScheduler({
      run: createToolRunner({
        tools: [blockerTool, counting],
        context: contextFor,
      }),
    });
    scheduler2.submit(
      request({
        id: "blocker",
        idempotencyKey: "k-blocker",
        toolName: "blocker",
        args: {},
        concurrencyClass: "serial",
      }),
    );
    const victim = scheduler2.submit(
      request({
        id: "victim",
        idempotencyKey: "k-victim",
        toolName: "counting",
        concurrencyClass: "serial",
      }),
    );
    expect(scheduler2.cancel("victim")).toBe(true);
    releaseBlocker();
    await scheduler2.result("blocker");
    expect(executions).toBe(0);
    expect(victim.status).toBe("cancelled");
  });

  test("host drains steer messages between calls via drainSteer", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const blockerTool = defineTool({
      name: "blocker",
      description: "Blocks until released.",
      schema: z.object({}),
      execute: async () => {
        await gate;
        return { ok: true, output: "done" };
      },
    });
    const scheduler = createAsyncToolScheduler({
      run: createToolRunner({ tools: [blockerTool], context: contextFor }),
    });
    const handle = scheduler.submit(
      request({ toolName: "blocker", args: {} }),
    );
    expect(handle.steer("redirect please")).toBe(true);
    expect(scheduler.drainSteer(handle.id)).toEqual(["redirect please"]);
    expect(handle.drainSteer()).toEqual([]);
    expect(scheduler.drainSteer("nope")).toEqual([]);
    release();
    expect(await scheduler.result(handle.id)).toEqual({
      ok: true,
      output: "done",
    });
  });
});

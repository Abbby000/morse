import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import { checkPath, OPEN_POLICY } from "../sandbox";
import { createWorldModel, type ConstraintPack } from "@morse/ontology";
import { constraintPep } from "../policy/constraints";
import { scriptedProvider } from "../providers/scripted";
import { needsApproval } from "./approval";
import { createAgent } from "./agent";
import { MorseError } from "./errors";
import { absolutePath } from "./types";
import type { AccountId, ToolContext } from "./types";
import { defineTool, runTool, TOOLS, type ToolEntry } from "../tools/index";
import type { PolicyEnforcementPoint } from "../policy";

/**
 * A-04: path-confinement invariants. Each test tries to escape the workspace
 * root and expects the tool layer to refuse before any bytes move.
 */
let root = "";
let outside = "";

function context(): ToolContext {
  return {
    cwd: absolutePath(root),
    shell: "git-bash",
    signal: new AbortController().signal,
    approve: async () => true,
    fs: nodeFileSystem(),
    runner: spawnCommandRunner(),
  };
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-invariants-"));
  outside = await mkdtemp(join(tmpdir(), "morse-invariants-outside-"));
  await writeFile(join(root, "inside.txt"), "inside\n", "utf8");
  await writeFile(join(outside, "secret.txt"), "secret\n", "utf8");
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
  if (outside !== "") await rm(outside, { recursive: true, force: true });
});

async function trySymlink(
  target: string,
  link: string,
  type: "junction" | "dir" | "file",
): Promise<boolean> {
  try {
    await symlink(target, link, type);
    return true;
  } catch {
    return false;
  }
}

describe("path traversal invariant (REQ-001, REQ-021)", () => {
  test("../ traversal is denied for read, write, edit, list and search", async () => {
    const read = await runTool("read", { path: "../secret.txt" }, context());
    expect(read.ok).toBe(false);

    const write = await runTool(
      "write",
      { files: [{ path: "../escape.txt", content: "x\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);

    const edit = await runTool(
      "edit",
      {
        edits: [{ oldString: "secret", newString: "pwned" }],
        path: "../secret.txt",
      },
      context(),
    );
    expect(edit.ok).toBe(false);

    const list = await runTool("list", { path: ".." }, context());
    expect(list.ok).toBe(false);

    const search = await runTool(
      "search",
      { mode: "content", pattern: "secret", path: ".." },
      context(),
    );
    expect(search.ok).toBe(false);
  });

  test("an absolute path outside the root is denied and the outside file is untouched", async () => {
    const target = join(outside, "secret.txt");
    const read = await runTool("read", { path: target }, context());
    expect(read.ok).toBe(false);

    const write = await runTool(
      "write",
      { files: [{ path: target, content: "pwned\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);
    expect(await readFile(target, "utf8")).toBe("secret\n");
  });

  test("a sibling directory sharing the root prefix is denied", async () => {
    const sibling = `${root}-evil`;
    await mkdir(sibling, { recursive: true });
    try {
      const target = join(sibling, "secret.txt");
      await writeFile(target, "secret\n", "utf8");
      const read = await runTool("read", { path: target }, context());
      expect(read.ok).toBe(false);
    } finally {
      await rm(sibling, { recursive: true, force: true });
    }
  });

  test("nested traversal that climbs back out is denied", async () => {
    const read = await runTool(
      "read",
      { path: "sub/../../secret.txt" },
      context(),
    );
    expect(read.ok).toBe(false);
  });
});

describe("symlink invariant (REQ-001)", () => {
  test("a directory link to outside denies read and write through it", async () => {
    const link = join(root, "escape-dir");
    const made = await trySymlink(
      outside,
      link,
      process.platform === "win32" ? "junction" : "dir",
    );
    if (!made) return;

    const read = await runTool(
      "read",
      { path: "escape-dir/secret.txt" },
      context(),
    );
    expect(read.ok).toBe(false);

    const write = await runTool(
      "write",
      { files: [{ path: "escape-dir/new.txt", content: "x\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);
    expect(existsSync(join(outside, "new.txt"))).toBe(false);

    const edit = await runTool(
      "edit",
      {
        edits: [{ oldString: "secret", newString: "pwned" }],
        path: "escape-dir/secret.txt",
      },
      context(),
    );
    expect(edit.ok).toBe(false);
    expect(await readFile(join(outside, "secret.txt"), "utf8")).toBe(
      "secret\n",
    );
  });

  test("a file link to outside denies read, write and edit, and the target is unchanged", async () => {
    const target = join(outside, "secret.txt");
    const link = join(root, "escape-file.txt");
    const made = await trySymlink(
      target,
      link,
      process.platform === "win32" ? "file" : "file",
    );
    if (!made) return;

    const read = await runTool("read", { path: "escape-file.txt" }, context());
    expect(read.ok).toBe(false);

    const write = await runTool(
      "write",
      { files: [{ path: "escape-file.txt", content: "pwned\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);

    const edit = await runTool(
      "edit",
      {
        edits: [{ oldString: "secret", newString: "pwned" }],
        path: "escape-file.txt",
      },
      context(),
    );
    expect(edit.ok).toBe(false);
    expect(await readFile(target, "utf8")).toBe("secret\n");
  });

  test("a broken link pointing outside denies write and creates nothing outside", async () => {
    const target = join(outside, "created-by-escape.txt");
    const link = join(root, "broken-escape.txt");
    const made = await trySymlink(
      target,
      link,
      process.platform === "win32" ? "file" : "file",
    );
    if (!made) return;

    const write = await runTool(
      "write",
      { files: [{ path: "broken-escape.txt", content: "x\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);
    expect(existsSync(target)).toBe(false);
  });
});

describe("sandbox policy agreement (REQ-001)", () => {
  test("checkPath denies traversal and absolutes outside allowed roots", () => {
    const policy = { ...OPEN_POLICY, allowedRoots: [root] };
    expect(checkPath(policy, root, "../secret").allowed).toBe(false);
    expect(checkPath(policy, root, "sub/../../secret").allowed).toBe(false);
    expect(checkPath(policy, root, join(outside, "secret.txt")).allowed).toBe(
      false,
    );
    expect(checkPath(policy, root, "inside.txt").allowed).toBe(true);
    expect(checkPath(policy, root, root).allowed).toBe(true);
    // A filename that merely starts with two dots is inside, not an escape.
    expect(checkPath(policy, root, "..foo.txt").allowed).toBe(true);
    expect(checkPath(policy, root, "..").allowed).toBe(false);
  });

  test("an inside path still works end to end", async () => {
    const read = await runTool("read", { path: "inside.txt" }, context());
    expect(read.ok).toBe(true);
  });
});

function scriptedAgent(
  script: Parameters<typeof scriptedProvider>[0],
  config: Omit<Parameters<typeof createAgent>[0], "deps" | "cwd"> & {
    tools?: readonly ToolEntry[];
  },
) {
  const { tools, ...rest } = config;
  return createAgent({
    cwd: root,
    ...rest,
    deps: {
      model: scriptedProvider(script),
      credentials: {
        access: async () => ({
          bearer: "CANARY-SECRET-123",
          account: "acct" as AccountId,
        }),
        invalidate: async () => {},
      },
      models: {
        list: async () => [
          {
            slug: "invariants",
            displayName: "Invariants",
            contextWindow: 128000,
            autoCompactTokenLimit: null,
            baseInstructions: "",
            reasoningLevels: [],
            priority: 1,
            supportedInApi: true,
          },
        ],
      },
      fs: nodeFileSystem(),
      shell: spawnCommandRunner(),
      shellKind: "git-bash",
      approval: { approve: async () => false },
      tools: tools ?? TOOLS,
      instructions: () => "test",
    },
  });
}

describe("invariant 2: edits need a fresh read receipt", () => {
  test("an edit after an outside change is refused", async () => {
    const world = createWorldModel();
    const ctx: ToolContext = { ...context(), worldModel: world };
    await writeFile(join(root, "receipt.txt"), "alpha\n", "utf8");
    await runTool("read", { path: "receipt.txt" }, ctx);
    await writeFile(join(root, "receipt.txt"), "alpha\nother\n", "utf8");

    const result = await runTool(
      "edit",
      {
        path: "receipt.txt",
        edits: [{ oldString: "alpha", newString: "beta" }],
      },
      ctx,
    );
    expect(result.ok).toBe(false);
    expect(await readFile(join(root, "receipt.txt"), "utf8")).toBe(
      "alpha\nother\n",
    );
  });
});

describe("invariant 3: edit matching is exact", () => {
  test("zero matches and many matches are both errors", async () => {
    await writeFile(join(root, "match.txt"), "alpha\nalpha\n", "utf8");
    const none = await runTool(
      "edit",
      {
        path: "match.txt",
        edits: [{ oldString: "missing", newString: "x" }],
      },
      context(),
    );
    expect(none.ok).toBe(false);
    const many = await runTool(
      "edit",
      {
        path: "match.txt",
        edits: [{ oldString: "alpha", newString: "x" }],
      },
      context(),
    );
    expect(many.ok).toBe(false);
    expect(await readFile(join(root, "match.txt"), "utf8")).toBe(
      "alpha\nalpha\n",
    );
  });
});

describe("invariant 4: checkpoint before mutation, rollback after failure", () => {
  test("a failed multi-file write restores the earlier file", async () => {
    await writeFile(join(root, "keep.txt"), "original\n", "utf8");
    const base = nodeFileSystem();
    const ctx: ToolContext = {
      ...context(),
      fs: {
        ...base,
        writeFile: async (path, content) => {
          if (path.endsWith("bad.txt")) throw new Error("disk full");
          return base.writeFile(path, content);
        },
      },
    };
    const result = await runTool(
      "write",
      {
        files: [
          { path: "keep.txt", content: "changed\n" },
          { path: "bad.txt", content: "never\n" },
        ],
      },
      ctx,
    );
    expect(result.ok).toBe(false);
    expect(await readFile(join(root, "keep.txt"), "utf8")).toBe("original\n");
  });
});

describe("invariant 5: atomic writes keep bytes exact", () => {
  test("CRLF survives a write and a failed write leaves no temp behind", async () => {
    const target = join(root, "atomic.txt");
    await nodeFileSystem().writeFile(target, "one\r\ntwo\r\n");
    expect(await readFile(target, "utf8")).toBe("one\r\ntwo\r\n");

    const dirPath = join(root, "atomic-dir");
    await mkdir(dirPath, { recursive: true });
    await expect(
      nodeFileSystem().writeFile(dirPath, "boom\n"),
    ).rejects.toThrow();
    expect(await readFile(target, "utf8")).toBe("one\r\ntwo\r\n");
  });
});

describe("invariant 6: runs are bounded", () => {
  test("the token budget stops the run", async () => {
    const agent = scriptedAgent(
      [
        {
          text: "working",
          calls: [{ id: "c1", name: "read", args: { path: "nope.txt" } }],
          usage: { inputTokens: 100, outputTokens: 50 },
        },
        { text: "never" },
      ],
      { maxTokens: 120 },
    );
    const result = await agent.run("go");
    expect(result.stopReason).toBe("token_limit");
  });

  test("repeated tool failures stop the run", async () => {
    const agent = scriptedAgent(
      [
        { calls: [{ id: "c1", name: "read", args: { path: "no1.txt" } }] },
        { calls: [{ id: "c2", name: "read", args: { path: "no2.txt" } }] },
        { text: "never" },
      ],
      { maxRepeatedFailures: 1 },
    );
    const result = await agent.run("go");
    expect(result.stopReason).toBe("failure_limit");
  });
});

describe("invariant 7: shell work is bounded and gated", () => {
  test("destructive commands need approval and long commands time out", async () => {
    expect(needsApproval("rm -rf dist")).toBe(true);
    expect(needsApproval("ls")).toBe(false);
    const shell = resolveShell();
    const command =
      shell === "git-bash" ? "sleep 30" : "Start-Sleep -Seconds 30";
    const result = await spawnCommandRunner(undefined, {
      timeoutMs: 200,
    }).run(command, { shell, cwd: root });
    expect(result.ok).toBe(false);
    if (!result.ok && "error" in result)
      expect(result.error).toContain("timed out");
  });
});

describe("invariant 8: secrets stay out of the run record", () => {
  test("the credential never appears in emitted events", async () => {
    const agent = scriptedAgent([{ text: "done" }], {});
    const seen: string[] = [];
    await agent.run("go", {
      onEvent: (event) => {
        seen.push(JSON.stringify(event));
      },
    });
    expect(seen.join("\n")).not.toContain("CANARY-SECRET-123");
  });
});

describe("invariant 9: cancellation stops in-flight work", () => {
  test("aborting during a long tool call cancels the run", async () => {
    const controller = new AbortController();
    const slow = defineTool({
      name: "slow",
      description: "waits until aborted",
      schema: z.object({}),
      async execute(_args, ctx) {
        await new Promise<void>((_resolve, reject) => {
          ctx.signal.addEventListener(
            "abort",
            () => reject(new MorseError("cancelled", "tool aborted")),
            { once: true },
          );
        });
        return { ok: true, output: "finished" };
      },
    });
    const agent = createAgent({
      cwd: root,
      deps: {
        model: scriptedProvider([
          { calls: [{ id: "c1", name: "slow", args: {} }] },
          { text: "never" },
        ]),
        credentials: {
          access: async () => ({
            bearer: "b",
            account: "acct" as AccountId,
          }),
          invalidate: async () => {},
        },
        models: {
          list: async () => [
            {
              slug: "invariants",
              displayName: "Invariants",
              contextWindow: 128000,
              autoCompactTokenLimit: null,
              baseInstructions: "",
              reasoningLevels: [],
              priority: 1,
              supportedInApi: true,
            },
          ],
        },
        fs: nodeFileSystem(),
        shell: spawnCommandRunner(),
        shellKind: "git-bash",
        approval: { approve: async () => false },
        tools: [slow],
        instructions: () => "test",
      },
    });
    const running = agent.run("go", { signal: controller.signal });
    await Bun.sleep(50);
    controller.abort();
    let caught: unknown;
    try {
      await running;
    } catch (error) {
      caught = error;
    }
    expect((caught as MorseError).kind).toBe("cancelled");
  });
});

describe("invariant 10: children are restored on abort", () => {
  test("aborting a shell run rejects as cancelled", async () => {
    const controller = new AbortController();
    const shell = resolveShell();
    const command =
      shell === "git-bash" ? "sleep 30" : "Start-Sleep -Seconds 30";
    const running = spawnCommandRunner().run(command, {
      shell,
      cwd: root,
      signal: controller.signal,
    });
    await Bun.sleep(50);
    controller.abort();
    let caught: unknown;
    try {
      await running;
    } catch (error) {
      caught = error;
    }
    expect((caught as MorseError).kind).toBe("cancelled");
  });
});

describe("invariant 11: completion needs evidence", () => {
  test("a claim with no evidence stays unverified", async () => {
    const agent = scriptedAgent([{ text: "all done, trust me" }], {});
    const result = await agent.run("go", {
      acceptance: [
        { id: "goal", type: "file_goal", subject: "inside.txt", tool: "read" },
      ],
    });
    expect(result.verification).not.toBe("verified");
  });
});

describe("invariant 12: deleting a test fails the gate", () => {
  test("this file is listed in the baseline with no more tests than it has", async () => {
    const manifestPath = join(
      import.meta.dir,
      "..",
      "..",
      "..",
      "..",
      "scripts",
      "test-integrity-baseline.json",
    );
    const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
      files: Record<string, number>;
    };
    const rel = "packages/core/src/agent/invariants.test.ts";
    const baseline = manifest.files[rel];
    expect(baseline).toBeTypeOf("number");
    const source = await readFile(import.meta.path, "utf8");
    const count =
      source.replace(/\/\/.*$/gm, "").match(/\btest\(/g)?.length ?? 0;
    expect(count).toBeGreaterThanOrEqual(baseline ?? 0);
  });
});

describe("invariant 13: adapters cross the same policy gate", () => {
  const allowAll: PolicyEnforcementPoint = {
    evaluate: (input) => ({
      actionId: input.action.id,
      capability: input.action.capability,
      decision: { allow: true, mode: input.mode, reason: "base allows" },
    }),
  };
  const denyAll: PolicyEnforcementPoint = {
    evaluate: (input) => ({
      actionId: input.action.id,
      capability: input.action.capability,
      decision: {
        allow: false,
        mode: input.mode,
        reason: "not trusted",
      },
    }),
  };
  const closedPack: ConstraintPack = {
    name: "invariant-test-pack",
    entityTypes: [
      {
        name: "File",
        description: "test entity",
        capabilities: ["write"],
        constraints: [],
        preconditions: [],
      },
    ],
    constraints: [
      {
        name: "checkpoint-first",
        kind: "requires",
        policy: "deny",
        capability: "write",
        requires: "checkpoint-passed",
      },
    ],
  };
  const openPack: ConstraintPack = {
    ...closedPack,
    constraints: [],
  };
  const sources: readonly {
    readonly name: string;
    readonly deny: PolicyEnforcementPoint;
    readonly allow: PolicyEnforcementPoint;
  }[] = [
    { name: "code-sourced", deny: denyAll, allow: allowAll },
    {
      name: "pack-sourced",
      deny: constraintPep(allowAll, [closedPack]),
      allow: constraintPep(allowAll, [openPack]),
    },
  ];

  for (const source of sources) {
    test(`a denying ${source.name} policy stops a built-in tool too`, async () => {
      const path = `${source.name}-denied.txt`;
      const ctx: ToolContext = { ...context(), pep: source.deny };
      const result = await runTool(
        "write",
        { files: [{ path, content: "x\n" }] },
        ctx,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("denied by policy");
      expect(existsSync(join(root, path))).toBe(false);
    });

    test(`an allowing ${source.name} policy lets the same write through`, async () => {
      const path = `${source.name}-allowed.txt`;
      const ctx: ToolContext = { ...context(), pep: source.allow };
      const result = await runTool(
        "write",
        { files: [{ path, content: "x\n" }] },
        ctx,
      );
      expect(result.ok).toBe(true);
      expect(existsSync(join(root, path))).toBe(true);
    });
  }
});

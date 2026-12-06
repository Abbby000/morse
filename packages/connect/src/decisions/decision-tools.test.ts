import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  absolutePath,
  type FileSystem,
  type SessionCheckpoint,
  type SessionStore,
  type ToolContext,
  type ToolEntry,
  type ToolResult,
} from "@morse/core";
import { z } from "zod";
import { createConnectManager } from "../connections/manager";
import {
  createDecisionTools,
  trackDecisionSession,
  withDecisionContext,
} from "./decision-tools";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "morse-decision-tools-"));
  dirs.push(dir);
  return dir;
}

function fakeFs(files: Record<string, string>): FileSystem {
  return {
    async readFile(path) {
      const contents = files[path];
      if (contents === undefined) throw new Error(`missing ${path}`);
      return Buffer.from(contents);
    },
    async writeFile(path, contents) {
      files[path] = contents;
    },
    async lstat() {
      return { isDirectory: () => false, isSymbolicLink: () => false };
    },
    async readdir() {
      return [];
    },
    async realpath(path) {
      return path;
    },
    join(dir, name) {
      return join(dir, name);
    },
  };
}

function toolContext(cwd: string, files: Record<string, string>): ToolContext {
  return {
    cwd: absolutePath(cwd),
    shell: "powershell",
    signal: new AbortController().signal,
    approve: async () => true,
    fs: fakeFs(files),
    runner: { run: async () => ({ ok: true, output: "" }) },
  };
}

function outputOf(result: ToolResult): string {
  if (!result.ok) throw new Error(result.error);
  return result.output;
}

function toolNamed(tools: readonly ToolEntry[], name: string): ToolEntry {
  const tool = tools.find((entry) => entry.name === name);
  if (tool === undefined) throw new Error(`missing tool ${name}`);
  return tool;
}

function idFrom(output: string): string {
  const match = /Recorded ((?:dec|act)_[a-f0-9]+)/.exec(output);
  if (match === null) throw new Error(`no id in ${output}`);
  return match[1] as string;
}

test("decision tools record graph metadata and recall it", async () => {
  const dataDir = tempDir();
  const cwd = join(dataDir, "repo");
  const manager = createConnectManager({ dataDir });
  try {
    const store = manager.decisionStore();
    const tools = createDecisionTools(store, {
      sessionId: "session-1",
      checkpointId: () => "checkpoint-1",
      now: () => new Date("2026-02-01T00:00:00.000Z"),
    });
    const ctx = toolContext(cwd, {});

    const parentOutput = outputOf(
      await toolNamed(tools, "record_decision").execute(
        {
          decision: "Use SQLite for decision memory",
          rationale: "One database keeps the graph together.",
          evidence: "migrations.ts",
          scopeKind: "repo",
        },
        ctx,
      ),
    );
    const parentId = idFrom(parentOutput);
    const childOutput = outputOf(
      await toolNamed(tools, "record_decision").execute(
        {
          decision: "Add parent-child edges",
          rationale: "Edges show which choice led to the next one.",
          evidence: "agent_decision_edges",
          scopeKind: "repo",
          parentId,
          edgeKind: "follows",
          confidence: 0.8,
        },
        ctx,
      ),
    );
    const childId = idFrom(childOutput);

    const repeat = outputOf(
      await toolNamed(tools, "record_decision").execute(
        {
          decision: "Use SQLite for decision memory",
          rationale: "One database keeps the graph together.",
          evidence: "migrations.ts",
          scopeKind: "repo",
        },
        ctx,
      ),
    );
    expect(idFrom(repeat)).toBe(parentId);
    expect(store.list({ scope: { kind: "repo", value: cwd } })).toHaveLength(2);

    const recalled = outputOf(
      await toolNamed(tools, "recall_decisions").execute(
        { scopeKind: "repo", limit: 20 },
        ctx,
      ),
    );
    expect(recalled).toContain(parentId);
    expect(recalled).toContain(childId);
    expect(recalled).toContain("led to");
    expect(recalled).toContain("confidence: 0.8");
    expect(recalled).toContain("session-1");

    const stored = store.list({ sessionId: "session-1" });
    expect(stored).toHaveLength(2);
    expect(stored.every((row) => row.checkpointId === "checkpoint-1")).toBe(
      true,
    );
    expect(store.listEdges(parentId)[0]?.kind).toBe("follows");

    const actionOutput = outputOf(
      await toolNamed(tools, "record_action").execute(
        {
          action: "Added agent_decision_edges",
          evidence: "migrations.ts",
          scopeKind: "repo",
          decisionId: childId,
        },
        ctx,
      ),
    );
    expect(actionOutput).toContain("act_");
    const bundle = store.recall({ scope: { kind: "repo", value: cwd } });
    expect(bundle.actions).toHaveLength(1);
    expect(bundle.actions[0]?.sessionId).toBe("session-1");
    expect(store.context({ scope: { kind: "repo", value: cwd } })).toContain(
      "Added agent_decision_edges",
    );
  } finally {
    manager.close();
  }
});

test("content hashes follow a file after a rename and superseded decisions stay hidden", async () => {
  const dataDir = tempDir();
  const cwd = join(dataDir, "repo");
  const original = join(cwd, "src", "old.ts");
  const renamed = join(cwd, "src", "new.ts");
  const manager = createConnectManager({ dataDir });
  try {
    const store = manager.decisionStore();
    const tools = createDecisionTools(store, { sessionId: "session-2" });
    const ctx = toolContext(cwd, {
      [original]: "export const answer = 42;\n",
      [renamed]: "export const answer = 42;\n",
    });

    const decisionOutput = outputOf(
      await toolNamed(tools, "record_decision").execute(
        {
          decision: "Keep the answer constant",
          rationale: "The value is part of the public contract.",
          evidence: "old.ts",
          scopeKind: "path",
          scopeValue: original,
        },
        ctx,
      ),
    );
    const decisionId = idFrom(decisionOutput);
    const saved = store.list({ scope: { kind: "path", value: original } });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.contentHash).toBeString();

    const afterRename = outputOf(
      await toolNamed(tools, "recall_decisions").execute(
        { contentPath: renamed },
        ctx,
      ),
    );
    expect(afterRename).toContain(decisionId);
    expect(afterRename).toContain("Keep the answer constant");

    outputOf(
      await toolNamed(tools, "record_decision").execute(
        {
          decision: "Replace the constant",
          rationale: "The contract changed.",
          evidence: "new.ts",
          scopeKind: "path",
          scopeValue: renamed,
          status: "superseded",
          parentId: decisionId,
          edgeKind: "supersedes",
        },
        ctx,
      ),
    );
    const visible = store.context({ scope: { kind: "repo", value: cwd } });
    expect(visible).not.toContain("Replace the constant");
    const explicit = store.context({
      scope: { kind: "repo", value: cwd },
      status: "superseded",
    });
    expect(explicit).toContain("superseded by");
    expect(explicit).toContain("Replace the constant");
  } finally {
    manager.close();
  }
});

test("path-scoped context is appended to path-aware tool results", async () => {
  const dataDir = tempDir();
  const cwd = join(dataDir, "repo");
  const target = join(cwd, "src", "agent.ts");
  const manager = createConnectManager({ dataDir });
  try {
    const store = manager.decisionStore();
    store.save({
      id: "path-decision",
      scopeKind: "path",
      scopeValue: target,
      decision: "Keep tool dispatch in core",
      rationale: "The host owns composition.",
      evidence: "agent.ts",
      createdAt: "2026-03-01T00:00:00.000Z",
    });
    const baseTool: ToolEntry = {
      name: "read",
      description: "read",
      schema: z.object({ path: z.string() }),
      async execute() {
        return { ok: true, output: "line output" };
      },
    };
    const wrapped = withDecisionContext([baseTool], store);
    const result = outputOf(
      await wrapped[0]!.execute({ path: "src/agent.ts" }, toolContext(cwd, {})),
    );
    expect(result).toContain("line output");
    expect(result).toContain("Keep tool dispatch in core");
  } finally {
    manager.close();
  }
});

test("tracked session stores bind decisions to the checkpoint", async () => {
  const dataDir = tempDir();
  const cwd = join(dataDir, "repo");
  const manager = createConnectManager({ dataDir });
  try {
    const store = manager.decisionStore();
    const base: SessionStore = {
      async save(checkpoint) {
        return {
          id: "checkpoint-99",
          createdAt: checkpoint.createdAt,
        };
      },
      async load() {
        return null;
      },
      async list() {
        return [];
      },
      async prune() {
        return 0;
      },
    };
    const tracked = trackDecisionSession(store, base, "session-99");
    const tools = createDecisionTools(store, {
      sessionId: tracked.sessionId,
      checkpointId: tracked.checkpointId,
    });
    const decisionId = idFrom(
      outputOf(
        await toolNamed(tools, "record_decision").execute(
          {
            decision: "Bind decisions to sessions",
            rationale: "A later agent can ask what one session knew.",
            evidence: "session.ts",
            scopeKind: "repo",
          },
          toolContext(cwd, {}),
        ),
      ),
    );
    const checkpoint: SessionCheckpoint = {
      version: 1,
      id: "checkpoint-99",
      createdAt: "2026-04-01T00:00:00.000Z",
      history: [],
    };
    const ref = await tracked.sessionStore.save(checkpoint);
    expect(ref.id).toBe("checkpoint-99");
    expect(tracked.checkpointId()).toBe("checkpoint-99");
    const row = store
      .list({ sessionId: "session-99" })
      .find((item) => item.id === decisionId);
    expect(row?.checkpointId).toBe("checkpoint-99");
  } finally {
    manager.close();
  }
});

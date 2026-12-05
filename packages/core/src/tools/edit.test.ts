import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodeFileSystem, spawnCommandRunner } from "@morse/adapters-local";
import { createWorldModel } from "../ontology";
import type { WorldModel } from "../ontology";
import { scriptedProvider } from "../providers/scripted";
import { createAgent } from "../agent/agent";
import { absolutePath } from "../agent/types";
import type { ModelInfo } from "../ports/model";
import type { AccountId, ToolContext } from "../agent/types";
import { runTool } from "./index";

let root = "";
let world: WorldModel;

function context(): ToolContext {
  return {
    cwd: absolutePath(root),
    shell: "git-bash",
    signal: new AbortController().signal,
    approve: async () => true,
    fs: nodeFileSystem(),
    runner: spawnCommandRunner(),
    worldModel: world,
  };
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-edit-receipt-"));
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
});

const editArgs = (path: string) => ({
  path,
  edits: [{ oldString: "alpha", newString: "beta" }],
});

describe("fresh ReadReceipt before edit", () => {
  test("editing a file that was never read is rejected", async () => {
    world = createWorldModel();
    await writeFile(join(root, "unread.txt"), "alpha\n", "utf8");

    const result = await runTool("edit", editArgs("unread.txt"), context());

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("read");
    expect(await readFile(join(root, "unread.txt"), "utf8")).toBe("alpha\n");
  });

  test("editing right after a read succeeds", async () => {
    world = createWorldModel();
    await writeFile(join(root, "fresh.txt"), "alpha\n", "utf8");

    const read = await runTool("read", { path: "fresh.txt" }, context());
    expect(read.ok).toBe(true);

    const result = await runTool("edit", editArgs("fresh.txt"), context());
    expect(result.ok).toBe(true);
    expect(await readFile(join(root, "fresh.txt"), "utf8")).toBe("beta\n");
  });

  test("editing after an external change is rejected as stale", async () => {
    world = createWorldModel();
    await writeFile(join(root, "stale.txt"), "alpha\n", "utf8");

    await runTool("read", { path: "stale.txt" }, context());
    await writeFile(join(root, "stale.txt"), "alpha\nexternal\n", "utf8");

    const result = await runTool("edit", editArgs("stale.txt"), context());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("changed since");
    expect(await readFile(join(root, "stale.txt"), "utf8")).toBe(
      "alpha\nexternal\n",
    );
  });

  test("re-reading after an external change makes the edit fresh again", async () => {
    world = createWorldModel();
    await writeFile(join(root, "reread.txt"), "alpha\n", "utf8");

    await runTool("read", { path: "reread.txt" }, context());
    await writeFile(join(root, "reread.txt"), "alpha\nexternal\n", "utf8");
    const stale = await runTool("edit", editArgs("reread.txt"), context());
    expect(stale.ok).toBe(false);

    await runTool("read", { path: "reread.txt" }, context());
    const fresh = await runTool("edit", editArgs("reread.txt"), context());
    expect(fresh.ok).toBe(true);
  });

  test("a second edit without a new read is rejected", async () => {
    world = createWorldModel();
    await writeFile(join(root, "twice.txt"), "alpha alpha\n", "utf8");

    await runTool("read", { path: "twice.txt" }, context());
    const first = await runTool(
      "edit",
      {
        path: "twice.txt",
        edits: [{ oldString: "alpha", newString: "beta", replaceAll: true }],
      },
      context(),
    );
    expect(first.ok).toBe(true);

    const second = await runTool("edit", editArgs("twice.txt"), context());
    expect(second.ok).toBe(false);
  });

  test("an edit that matches nothing is an error and writes nothing", async () => {
    const ctx = context();
    delete ctx.worldModel;
    await writeFile(join(root, "nomatch.txt"), "alpha\n", "utf8");

    const result = await runTool(
      "edit",
      {
        path: "nomatch.txt",
        edits: [{ oldString: "missing", newString: "beta" }],
      },
      ctx,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("was not found");
    expect(await readFile(join(root, "nomatch.txt"), "utf8")).toBe("alpha\n");
  });

  test("an edit that matches twice without replaceAll is an error", async () => {
    const ctx = context();
    delete ctx.worldModel;
    await writeFile(
      join(root, "twice-match.txt"),
      "alpha\nbeta\nalpha\n",
      "utf8",
    );

    const result = await runTool("edit", editArgs("twice-match.txt"), ctx);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("matched 2 times");
    expect(await readFile(join(root, "twice-match.txt"), "utf8")).toBe(
      "alpha\nbeta\nalpha\n",
    );
  });

  test("more surrounding text makes a repeated edit unique", async () => {
    const ctx = context();
    delete ctx.worldModel;
    await writeFile(
      join(root, "anchored.txt"),
      "alpha beta\nalpha gamma\n",
      "utf8",
    );

    const result = await runTool(
      "edit",
      {
        path: "anchored.txt",
        edits: [{ oldString: "alpha gamma", newString: "alpha delta" }],
      },
      ctx,
    );

    expect(result.ok).toBe(true);
    expect(await readFile(join(root, "anchored.txt"), "utf8")).toBe(
      "alpha beta\nalpha delta\n",
    );
  });

  test("without a world model the receipt check is skipped", async () => {
    await writeFile(join(root, "nocheck.txt"), "alpha\n", "utf8");
    const ctx = context();
    delete ctx.worldModel;

    const result = await runTool("edit", editArgs("nocheck.txt"), ctx);
    expect(result.ok).toBe(true);
  });
});

const MODEL: ModelInfo = {
  slug: "receipt-test",
  displayName: "Receipt test",
  contextWindow: 128000,
  autoCompactTokenLimit: null,
  baseInstructions: "",
  reasoningLevels: [],
  priority: 1,
  supportedInApi: true,
};

describe("receipt check through the agent loop", () => {
  test("an edit call with no prior read leaves the file unchanged", async () => {
    world = createWorldModel();
    await writeFile(join(root, "agent-unread.txt"), "alpha\n", "utf8");
    const model = scriptedProvider([
      {
        calls: [
          {
            id: "c1",
            name: "edit",
            args: editArgs("agent-unread.txt"),
          },
        ],
      },
      { text: "done" },
    ]);
    const agent = createAgent({
      cwd: root,
      deps: {
        model,
        credentials: {
          access: async () => ({
            bearer: "test",
            account: "acct" as AccountId,
          }),
          invalidate: async () => {},
        },
        models: { list: async () => [MODEL] },
        fs: nodeFileSystem(),
        shell: spawnCommandRunner(),
        shellKind: "git-bash",
        approval: { approve: async () => false },
        tools: (await import("./index")).TOOLS.filter((tool) =>
          ["read", "edit"].includes(tool.name),
        ),
        instructions: () => "test",
        worldModel: world,
      },
    });

    const result = await agent.run("change alpha to beta");
    expect(result.stopReason).toBe("end_turn");
    expect(await readFile(join(root, "agent-unread.txt"), "utf8")).toBe(
      "alpha\n",
    );
  });
});

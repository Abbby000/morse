/**
 * Ontology A/B comparison harness (D-07).
 *
 * Runs one prompt through the same agent twice, with the world-model
 * projection on and off, five times per arm, and records the prompt cost and
 * whether the run completed. The scripted provider answers identically in
 * both arms by construction, so accuracy differences cannot appear here; the
 * decidable number is the context cost of the ontology. Accuracy needs a real
 * model and is recorded separately in `docs/ab-report.md`, whose protocol and
 * kill criteria are fixed in advance.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgent,
  createCoreRuntime,
  type AccountId,
  type ModelInfo,
} from "@morse/core";
import { scriptedProvider } from "@morse/core/providers";
import {
  createWorldModel,
  entityId,
  type WorldModel,
} from "@morse/core/ontology";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";

const MODEL: ModelInfo = {
  slug: "compare-scripted",
  displayName: "Compare scripted model",
  contextWindow: 128000,
  autoCompactTokenLimit: null,
  baseInstructions: "",
  reasoningLevels: [],
  priority: 1,
  supportedInApi: true,
};

export type OntologyMode = "on" | "off";

export type ArmResult = {
  readonly mode: OntologyMode;
  readonly runs: number;
  /** Runs that completed and whose projection presence matched the mode. */
  readonly passed: number;
  /** Instructions length per run, in characters. */
  readonly instructionChars: readonly number[];
};

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export async function runArm(
  mode: OntologyMode,
  worldModel: WorldModel,
  workspace: string,
  runs = 5,
): Promise<ArmResult> {
  const instructionChars: number[] = [];
  let passed = 0;
  for (let index = 0; index < runs; index += 1) {
    const provider = scriptedProvider([{ text: "done" }]);
    const runtime = createCoreRuntime();
    const agent = createAgent({
      cwd: workspace,
      ontologyMode: mode,
      deps: {
        model: provider,
        credentials: {
          access: async () => ({
            bearer: "b",
            account: "acct" as AccountId, // typed-ok: the scripted provider never reads the account
          }),
          invalidate: async () => {},
        },
        models: { list: async () => [MODEL] },
        fs: nodeFileSystem(),
        shell: spawnCommandRunner(),
        shellKind: resolveShell(),
        approval: { approve: async () => false },
        tools: runtime.tools,
        instructions: runtime.instructions,
        worldModel,
      },
    });
    await agent.run("inspect the workspace");
    const instructions = provider.requests()[0]?.instructions;
    if (instructions === undefined) continue;
    const projected = instructions.includes("World model");
    if (projected === (mode === "on")) passed += 1;
    instructionChars.push(instructions.length);
  }
  return { mode, runs, passed, instructionChars };
}

/** A world model big enough that its projection is visible in the prompt. */
export function modelFixture(): WorldModel {
  const world = createWorldModel();
  for (let index = 0; index < 20; index += 1) {
    const id = entityId(`File:src/file-${index}.ts`);
    if (id === null) throw new Error("fixture entity id is invalid");
    world.addEntity({
      id,
      type: "File",
      props: { path: `src/file-${index}.ts`, hash: `h-${index}` },
      provenance: { source: "read tool", trust: "tool-data" },
    });
  }
  return world;
}

export function formatCompare(
  on: ArmResult,
  off: ArmResult,
): string {
  const meanOn = mean(on.instructionChars);
  const meanOff = mean(off.instructionChars);
  const delta = meanOn - meanOff;
  const percent = meanOff === 0 ? 0 : (delta / meanOff) * 100;
  return [
    "| Arm | Runs | Passed | Mean instructions chars |",
    "| --- | ---- | ------ | ----------------------- |",
    `| ontology on | ${on.runs} | ${on.passed} | ${meanOn.toFixed(0)} |`,
    `| ontology off | ${off.runs} | ${off.passed} | ${meanOff.toFixed(0)} |`,
    "",
    `Projection cost: ${delta.toFixed(0)} chars per turn (${percent.toFixed(1)} percent over the off arm).`,
  ].join("\n");
}

if (import.meta.main) {
  const workspace = await mkdtemp(join(tmpdir(), "morse-compare-"));
  try {
    const world = modelFixture();
    const on = await runArm("on", world, workspace);
    const off = await runArm("off", world, workspace);
    console.log(formatCompare(on, off));
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
